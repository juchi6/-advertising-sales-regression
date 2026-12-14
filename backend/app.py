import os
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI()

# Web addresses allowed to call this API, separated by commas.
# Set ALLOWED_ORIGINS on the host to the frontend's address; locally it defaults to the Vite dev server.
ALLOWED_ORIGINS = [
    origin.strip().rstrip('/')
    for origin in os.environ.get('ALLOWED_ORIGINS', 'http://localhost:5173').split(',')
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=['*'],
    allow_headers=['*'],
)

model = joblib.load(Path(__file__).parent / 'model' / 'sales_model.joblib')

# Range of the training data. Predictions outside it are not trusted.
TV_MIN, TV_MAX = 0.7, 296.4
RADIO_MIN, RADIO_MAX = 0.0, 49.6
STEP = 10  # size of the "what if I add more" comparisons
LOW_TV = 20  # below this, the model's errors were largest


class Spend(BaseModel):
    tv: float = Field(ge=TV_MIN, le=TV_MAX)
    radio: float = Field(ge=RADIO_MIN, le=RADIO_MAX)


def features(tv, radio):
    """The same columns as features(..., 'sqrt TV') in the notebook."""
    tv = np.atleast_1d(np.asarray(tv, dtype=float))
    radio = np.broadcast_to(np.asarray(radio, dtype=float), tv.shape)
    root_tv = np.sqrt(tv)
    return pd.DataFrame({
        'const': 1.0,
        'sqrt_TV': root_tv,
        'radio': radio,
        'sqrtTV_radio': root_tv * radio,
    })


def sales(tv, radio):
    return np.asarray(model.predict(features(tv, radio)))


def tv_gain(tv, radio):
    """Extra sales from STEP more TV spend (or the last STEP, at the top of the range)."""
    lo = min(tv, TV_MAX - STEP)
    return float(sales(lo + STEP, radio)[0] - sales(lo, radio)[0])


def radio_gain(tv, radio):
    lo = min(radio, RADIO_MAX - STEP)
    return float(sales(tv, lo + STEP)[0] - sales(tv, lo)[0])


@app.post('/predict')
def predict(spend: Spend):
    tv, radio = spend.tv, spend.radio

    # 95% prediction interval for a single campaign.
    frame = model.get_prediction(features(tv, radio)).summary_frame(alpha=0.05)
    predicted = float(frame['mean'].iloc[0])

    # A comparison TV level for the explainer: low if the user is high, and the reverse.
    ref_tv = 50.0 if tv >= 150 else 250.0

    curve_tv = np.linspace(TV_MIN, TV_MAX, 60)
    return {
        'predicted_sales': predicted,
        'low': float(frame['obs_ci_lower'].iloc[0]),
        'high': float(frame['obs_ci_upper'].iloc[0]),
        'typical_sales': float(np.mean(model.model.endog)),
        'gain': {'tv': tv_gain(tv, radio), 'radio': radio_gain(tv, radio)},
        'reference': {
            'tv': ref_tv,
            'tv_gain': tv_gain(ref_tv, radio),
            'radio_gain': radio_gain(ref_tv, radio),
        },
        'step': STEP,
        'low_tv': tv < LOW_TV,
        'curve': {
            'tv': curve_tv.round(2).tolist(),
            'sales': sales(curve_tv, radio).round(3).tolist(),
            'sales_no_radio': sales(curve_tv, 0).round(3).tolist(),
        },
    }
