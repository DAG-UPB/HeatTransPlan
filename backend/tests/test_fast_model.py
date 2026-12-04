"""The fast COP predictor gives exactly model.predict, bit for bit, for every
heat pump of both trained models, at every batch size the search uses."""

import numpy as np
import pandas as pd
import pytest

from app.services.optimization import alternatives as A
from app.services.optimization.fast_model import FastPipeline, fast


def _models():
    model_2t, alts = A._load_model_and_data()
    return [("2t", model_2t, ["T_Rücklauf_Quelle", "T_Vorlauf_Senke"]),
            ("4t", A._model_4t(), ["T_Vorlauf_Quelle", "T_Rücklauf_Quelle", "T_Rücklauf_Senke", "T_Vorlauf_Senke"])], alts


@pytest.mark.parametrize("n", [1, 2, 3, 17, 64, 255, 1000])
def test_fast_predict_is_bit_identical(n):
    models, alts = _models()
    rng = np.random.default_rng(n)
    for _, model, num_cols in models:
        f = fast(model)
        for alt in alts:
            cols = {c: rng.uniform(-10, 220, n) for c in num_cols}
            cols["Medium_Senke"] = [alt["medium_sink"]] * n
            cols["Kältemittel_stufen"] = [alt["Kältemittel_stufen"]] * n
            want = model.predict(pd.DataFrame(cols))
            got = f.predict(cols)
            assert got.dtype == want.dtype and got.shape == want.shape
            assert np.array_equal(got, want), (alt["name"], n)


def test_unknown_category_and_scalar_columns():
    models, _ = _models()
    for _, model, num_cols in models:
        cols = {c: [50.0, 80.0, 120.0] for c in num_cols}
        cols.update({"Medium_Senke": "Water", "Kältemittel_stufen": "NotARefrigerant"})
        frame = pd.DataFrame({k: v if isinstance(v, list) else [v] * 3 for k, v in cols.items()})
        assert np.array_equal(fast(model).predict(cols, n=3), model.predict(frame))


def test_only_the_known_layout_is_accepted():
    with pytest.raises(Exception):
        FastPipeline(object())


def test_any_other_model_keeps_its_own_predict():
    class Stand:
        def predict(self, frame):
            return frame["a"].to_numpy() * 2

    out = fast(Stand()).predict({"a": [1.0, 2.0], "b": "x"}, n=2)
    assert list(out) == [2.0, 4.0]
