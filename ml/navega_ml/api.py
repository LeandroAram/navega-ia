"""Optional local API for NAVEGA-Lab and analysis. The extension does NOT need it: it infers locally.

uvicorn navega_ml.api:app --host 127.0.0.1 --port 8765
"""
import json
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from .policy import decide
from .schema import validate_dataset, validate_raw

MODEL_PATH = Path(__file__).resolve().parents[1] / 'artifacts' / 'model.json'


class Raw(BaseModel):
    model_config = ConfigDict(extra='forbid')
    window_ms: int = Field(ge=0)
    clicks: int = Field(ge=0)
    repeat_clicks: int = Field(ge=0)
    dead_clicks: int = Field(ge=0)
    edits: int = Field(ge=0)
    scroll_groups: int = Field(ge=0)
    scroll_reversals: int = Field(ge=0)
    backtracks: int = Field(ge=0)
    section_changes: int = Field(ge=0)
    revisits: int = Field(ge=0)
    invalid_events: int = Field(ge=0)
    focus_changes: int = Field(ge=0)
    longest_gap_ms: int = Field(ge=0)


class State(BaseModel):
    model_config = ConfigDict(extra='forbid')
    now: float = 0
    lastOfferAt: Optional[float] = None
    suppressed: bool = False
    adjustment: float = Field(default=0, ge=-0.1, le=0.2)


class PredictRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    raw: Raw
    state: State = State()


def create_app(model_path=MODEL_PATH):
    model = json.loads(Path(model_path).read_text(encoding='utf-8'))
    app = FastAPI(title='NAVEGA-IA local model API', docs_url=None, redoc_url=None)

    @app.get('/model')
    def info():
        return {'type': model['type'], 'classes': model['classes'], 'threshold': model['threshold'], 'meta': model['meta']}

    @app.post('/predict')
    def predict(body: PredictRequest):
        try:
            raw = validate_raw(body.raw.model_dump())
        except ValueError as error:
            raise HTTPException(422, str(error))
        return decide(model, raw, body.state.model_dump())

    @app.post('/validate')
    def validate(body: dict):
        try:
            data = validate_dataset(body)
        except ValueError as error:
            raise HTTPException(422, str(error))
        return {'valid': True, 'origin': data['origin'], 'windows': len(data['windows']),
                'labeled': sum(w['label'] is not None for w in data['windows'])}
    return app


app = create_app() if MODEL_PATH.exists() else None
