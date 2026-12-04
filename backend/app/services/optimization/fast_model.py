"""The COP models' predict without sklearn's per-call overhead.

A trained COP model is a Pipeline: a ColumnTransformer (numeric columns:
median imputer and standard scaler; categorical columns: most-frequent
imputer and one-hot encoder) in front of an MLPRegressor (ReLU, identity
output). sklearn validates and converts the input at every step of every
call; the optimization calls the model once per heat pump, so that checking
cost more than the prediction itself.

FastPipeline does the same arithmetic in the same order on the same matrix
shapes, so its results are bit for bit those of model.predict
(tests/test_fast_model.py holds the two to exact equality). It refuses any
pipeline that is not of this form.
"""

from __future__ import annotations

from typing import Any, Dict, Mapping, Sequence

import numpy as np


class FastPipeline:
    def __init__(self, pipe: Any):
        pre = pipe.named_steps["preprocessor"]
        mlp = pipe.named_steps["model"]
        parts = [tr for tr in pre.transformers_ if tr[0] != "remainder"]
        if pre.remainder != "drop" or [p[0] for p in parts] != ["num", "cat"]:
            raise ValueError("unexpected preprocessor layout")
        if mlp.activation != "relu" or mlp.out_activation_ != "identity" or mlp.n_outputs_ != 1:
            raise ValueError("unexpected network")
        (_, num_pipe, num_cols), (_, cat_pipe, cat_cols) = parts
        num_imp = num_pipe.named_steps["imputer"]
        scaler = num_pipe.named_steps["scaler"]
        cat_imp = cat_pipe.named_steps["imputer"]
        onehot = cat_pipe.named_steps["onehot"]
        if (num_imp.strategy != "median" or not scaler.with_mean or not scaler.with_std
                or cat_imp.strategy != "most_frequent" or onehot.handle_unknown != "ignore"
                or onehot.drop is not None):
            raise ValueError("unexpected preprocessing")
        self.num_cols = list(num_cols)
        self.cat_cols = list(cat_cols)
        self.num_fill = np.asarray(num_imp.statistics_, dtype=float)
        self.mean = scaler.mean_
        self.scale = scaler.scale_
        self.cat_fill = list(cat_imp.statistics_)
        self.cat_index = [{v: i for i, v in enumerate(c)} for c in onehot.categories_]
        self.cat_width = [len(c) for c in onehot.categories_]
        self.coefs = mlp.coefs_
        self.intercepts = mlp.intercepts_

    def predict(self, cols: Mapping[str, Any], n: int | None = None) -> np.ndarray:
        """Predictions for the rows given column by column (arrays or lists
        of equal length; a categorical column may be a single value)."""
        if n is None:
            n = len(cols[self.num_cols[0]])
        num = np.empty((n, len(self.num_cols)), dtype=float)
        for j, c in enumerate(self.num_cols):
            num[:, j] = np.asarray(cols[c], dtype=float)
        missing = np.isnan(num)
        if missing.any():
            num[missing] = np.take(self.num_fill, np.nonzero(missing)[1])
        num -= self.mean
        num /= self.scale
        onehot = np.zeros((n, sum(self.cat_width)), dtype=float)
        offset = 0
        for j, c in enumerate(self.cat_cols):
            vals = cols[c]
            if isinstance(vals, str) or not isinstance(vals, (Sequence, np.ndarray)):
                vals = [vals] * n
            index = self.cat_index[j]
            for r, v in enumerate(vals):
                if v is None or (isinstance(v, float) and v != v):
                    v = self.cat_fill[j]
                k = index.get(v)
                if k is not None:
                    onehot[r, offset + k] = 1.0
            offset += self.cat_width[j]
        act = np.hstack([num, onehot])
        last = len(self.coefs) - 1
        for i in range(len(self.coefs)):
            act = act @ self.coefs[i]
            act += self.intercepts[i]
            if i != last:
                np.maximum(act, 0, out=act)
        return act.ravel()


_cache: Dict[int, tuple] = {}


class _Plain:
    """Any other model (a stand-in in a test, a pipeline of another form):
    its own predict on a DataFrame, as before."""

    def __init__(self, pipe: Any):
        self.pipe = pipe

    def predict(self, cols: Mapping[str, Any], n: int | None = None) -> np.ndarray:
        import pandas as pd

        if n is None:
            n = len(next(v for v in cols.values() if not isinstance(v, str)))
        frame = {k: ([v] * n if isinstance(v, str) or not isinstance(v, (Sequence, np.ndarray)) else v)
                 for k, v in cols.items()}
        return self.pipe.predict(pd.DataFrame(frame))


def fast(pipe: Any) -> Any:
    """The fast predictor of a loaded model, built once per model object (the
    model is kept with it, so its id cannot be reused by another object). A
    model not of the known form keeps its own predict."""
    hit = _cache.get(id(pipe))
    if hit is None or hit[0] is not pipe:
        try:
            predictor: Any = FastPipeline(pipe)
        except Exception:
            predictor = _Plain(pipe)
        hit = _cache[id(pipe)] = (pipe, predictor)
    return hit[1]
