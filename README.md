# Advertising and sales: a regression model and forecast app

This project looks at how TV, radio and newspaper advertising relate to sales, using 200 past campaigns. A regression model is built and tested in a Jupyter notebook, then served by a FastAPI backend. A React page lets you set TV and radio spend with sliders and see the forecast sales, the likely range, and what more spend on each channel would do.

**Try the app:** https://advertising-sales-regression.vercel.app/

The backend runs on a free server that sleeps when idle, so the first forecast can take up to a minute to appear.

## Findings

- **TV has diminishing returns.** Raising TV spend from 10 to 20 adds about 1.23 to sales; raising it from 200 to 210 adds only 0.33.
- **Radio works better alongside TV.** With radio at 23, adding 10 to radio adds about 0.58 to sales when TV is 25, and 2.71 when TV is 225.
- **Newspaper has no significant effect** once TV and radio are included (p = 0.70), so it is left out of the model.

The final model is:

```
sales = 4.359 + 0.446 √TV − 0.049 radio + 0.0214 (√TV × radio)
```

On the 40 held-out test campaigns it has RMSE 0.416 and R² 0.995, compared with RMSE 1.782 and R² 0.899 for a plain linear model on all three channels.

## Project structure

```
advertising-regression/
├── README.md
├── .gitignore
├── data/
│   └── advertising.csv          # 200 campaigns: TV, radio, newspaper, sales
├── notebooks/
│   ├── advertising_regression.ipynb   # analysis, model choice and report
│   └── requirements.txt
├── backend/
│   ├── app.py                   # FastAPI server with a /predict endpoint
│   ├── requirements.txt
│   └── model/
│       └── sales_model.joblib   # trained model, written by the notebook
└── frontend/
    ├── package.json
    ├── vite.config.js
    ├── index.html
    └── src/
        ├── main.jsx
        └── App.jsx              # sliders, forecast, chart and explainer
```

## Getting started

You need Python 3.10 or later and Node.js 18 or later.

### 1. Set up Python

From the project folder, create and activate a virtual environment, then install both sets of requirements:

```
python -m venv .venv
.venv\Scripts\activate           # Windows
source .venv/bin/activate        # macOS / Linux

pip install -r notebooks/requirements.txt
pip install -r backend/requirements.txt
```

### 2. Run the notebook (optional)

The trained model is already in `backend/model/`. To rebuild it, open `notebooks/advertising_regression.ipynb` and run all cells. The notebook reads `../data/advertising.csv` and saves the model to `../backend/model/sales_model.joblib`.

### 3. Start the backend

```
cd backend
uvicorn app:app --reload
```

The API runs at http://localhost:8000. Interactive docs are at http://localhost:8000/docs.

### 4. Start the frontend

In a second terminal:

```
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The backend must be running for forecasts to appear.

## Deploying

The backend and frontend are hosted separately, and each reads the other's address from a setting:

| Part | Host | Root directory | Commands | Setting |
|---|---|---|---|---|
| Backend | Render web service | `backend` | Build: `pip install -r requirements.txt`<br>Start: `uvicorn app:app --host 0.0.0.0 --port $PORT` | `ALLOWED_ORIGINS` = the frontend's address |
| Frontend | Vercel project | `frontend` | Detected automatically (Vite) | `VITE_API_URL` = the backend's address |

`backend/requirements.txt` is pinned to the versions the model was saved with, and `backend/.python-version` sets Python 3.13.7. Keep these in step if you retrain the model with newer packages.

## API

`POST /predict`

Request:

```json
{ "tv": 200, "radio": 23 }
```

`tv` must be between 0.7 and 296.4 and `radio` between 0 and 49.6, the ranges in the training data. Values outside these are rejected with a 422 error.

Response fields:

| Field | Meaning |
|---|---|
| `predicted_sales` | Forecast sales |
| `low`, `high` | 95% prediction interval for a single campaign |
| `typical_sales` | Average sales in the training data |
| `gain.tv`, `gain.radio` | Change in forecast sales from adding 10 to that channel |
| `reference` | The same gains at a comparison TV level, used by the explainer |
| `low_tv` | `true` when TV is under 20, where the model is least accurate |
| `curve` | Points for the chart: sales across TV spend, with and without radio |

## Method

1. Split the data into 160 training and 40 test campaigns.
2. Fitted a linear regression on TV, radio and newspaper. Its residuals were curved and not normal.
3. Compared five candidate models by 5-fold cross-validation on the training set only. The square-root TV model with a TV × radio interaction had the lowest error and AIC.
4. Checked assumptions, robust standard errors and the influence of the largest errors.
5. Tested once on the held-out 40 campaigns.

## Limitations

- The residuals still show mild curvature, unequal spread and heavier tails than normal. The terms remain significant with robust standard errors.
- Forecasts are least reliable at very low TV spend, where the largest errors were.
- Some candidate terms were first explored on the full dataset before the split, so the test result may be slightly optimistic.
- The data show association, not proof that advertising causes sales.
