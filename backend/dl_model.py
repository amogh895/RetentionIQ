from __future__ import annotations

import copy
import numpy as np
import torch
import torch.nn as nn
from sklearn.base import BaseEstimator, ClassifierMixin
from sklearn.model_selection import train_test_split
from sklearn.utils._tags import ClassifierTags


class TabularResNet(nn.Module):
    """Residual Multi-Layer Perceptron tailored for tabular customer churn prediction."""

    def __init__(self, input_dim: int, hidden_dim: int = 64, dropout: float = 0.25) -> None:
        super().__init__()
        self.in_proj = nn.Sequential(
            nn.Linear(input_dim, hidden_dim),
            nn.LayerNorm(hidden_dim),
            nn.SiLU(),
            nn.Dropout(dropout),
        )
        self.res_block = nn.Sequential(
            nn.Linear(hidden_dim, hidden_dim),
            nn.LayerNorm(hidden_dim),
            nn.SiLU(),
            nn.Dropout(dropout * 0.8),
            nn.Linear(hidden_dim, hidden_dim),
            nn.LayerNorm(hidden_dim),
        )
        self.act = nn.SiLU()
        self.head = nn.Linear(hidden_dim, 1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h = self.in_proj(x)
        h = self.act(h + self.res_block(h))
        return self.head(h)


class PyTorchChurnClassifier(ClassifierMixin, BaseEstimator):
    """Scikit-learn compatible PyTorch neural network with Integrated Gradients attribution."""

    _estimator_type = "classifier"

    def __init__(
        self,
        hidden_dim: int = 64,
        dropout: float = 0.25,
        lr: float = 4e-3,
        weight_decay: float = 1e-3,
        epochs: int = 28,
        batch_size: int = 512,
        patience: int = 5,
        use_class_weight: bool = True,
        random_state: int = 42,
    ) -> None:
        self.hidden_dim = hidden_dim
        self.dropout = dropout
        self.lr = lr
        self.weight_decay = weight_decay
        self.epochs = epochs
        self.batch_size = batch_size
        self.patience = patience
        self.use_class_weight = use_class_weight
        self.random_state = random_state

        self.classes_ = np.array([0, 1])
        self.input_dim_: int = 0
        self.net_: TabularResNet | None = None
        self.feature_importances_: np.ndarray | None = None
        self.best_val_loss_: float = float("inf")
        self.stopped_epoch_: int = 0

    def __sklearn_tags__(self):
        tags = super().__sklearn_tags__()
        tags.estimator_type = "classifier"
        tags.classifier_tags = ClassifierTags()
        return tags

    def fit(self, X: np.ndarray, y: np.ndarray) -> "PyTorchChurnClassifier":
        torch.manual_seed(self.random_state)
        np.random.seed(self.random_state)

        X_arr = np.asarray(X, dtype=np.float32)
        y_arr = np.asarray(y, dtype=np.float32).reshape(-1, 1)

        self.input_dim_ = X_arr.shape[1]
        self.net_ = TabularResNet(
            input_dim=self.input_dim_,
            hidden_dim=self.hidden_dim,
            dropout=self.dropout,
        )

        # Stratified validation split for early stopping & checkpoint restoration
        y_flat = y_arr.ravel().astype(int)
        if len(X_arr) >= 60 and np.bincount(y_flat).min() >= 4:
            X_tr, X_val, y_tr, y_val = train_test_split(
                X_arr, y_arr, test_size=0.15, random_state=self.random_state, stratify=y_flat
            )
        else:
            X_tr, X_val, y_tr, y_val = X_arr, X_arr, y_arr, y_arr

        X_t = torch.from_numpy(X_tr)
        y_t = torch.from_numpy(y_tr)
        X_val_t = torch.from_numpy(X_val)
        y_val_t = torch.from_numpy(y_val)
        n = len(X_t)

        # Mild class imbalance weighting (capped sqrt ratio to preserve probability calibration)
        if self.use_class_weight and y_tr.sum() > 0:
            neg_pos_ratio = float((len(y_tr) - y_tr.sum()) / max(1.0, float(y_tr.sum())))
            pos_w = torch.tensor([min(2.0, float(np.sqrt(neg_pos_ratio)))], dtype=torch.float32)
            criterion = nn.BCEWithLogitsLoss(pos_weight=pos_w)
        else:
            criterion = nn.BCEWithLogitsLoss()

        optimizer = torch.optim.AdamW(
            self.net_.parameters(), lr=self.lr, weight_decay=self.weight_decay
        )
        scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=self.epochs)

        best_state = copy.deepcopy(self.net_.state_dict())
        best_val = float("inf")
        wait = 0
        self.stopped_epoch_ = self.epochs

        for ep in range(1, self.epochs + 1):
            self.net_.train()
            perm = torch.randperm(n)
            for start in range(0, n, self.batch_size):
                idx = perm[start : start + self.batch_size]
                optimizer.zero_grad()
                logits = self.net_(X_t[idx])
                loss = criterion(logits, y_t[idx])
                loss.backward()
                optimizer.step()
            scheduler.step()

            self.net_.eval()
            with torch.no_grad():
                val_loss = float(criterion(self.net_(X_val_t), y_val_t).item())
            if val_loss < best_val - 1e-4:
                best_val = val_loss
                best_state = copy.deepcopy(self.net_.state_dict())
                wait = 0
            else:
                wait += 1
                if wait >= self.patience:
                    self.stopped_epoch_ = ep
                    break

        self.best_val_loss_ = round(best_val, 4)
        self.net_.load_state_dict(best_state)
        self.net_.eval()
        self.feature_importances_ = self._compute_global_saliency(X_arr[: min(400, len(X_arr))])
        return self

    def _compute_global_saliency(self, X_sample: np.ndarray) -> np.ndarray:
        assert self.net_ is not None
        self.net_.eval()
        x_t = torch.tensor(X_sample, dtype=torch.float32, requires_grad=True)
        logits = self.net_(x_t).sum()
        grads = torch.autograd.grad(logits, x_t)[0]
        saliency = (grads * x_t).abs().mean(dim=0).detach().numpy()
        return np.asarray(saliency, dtype=float)

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        assert self.net_ is not None
        self.net_.eval()
        X_t = torch.tensor(np.asarray(X, dtype=np.float32), dtype=torch.float32)
        with torch.no_grad():
            probs_pos = torch.sigmoid(self.net_(X_t)).squeeze(1).numpy()
        probs_pos = np.clip(probs_pos, 1e-6, 1.0 - 1e-6)
        return np.column_stack([1.0 - probs_pos, probs_pos])

    def predict(self, X: np.ndarray) -> np.ndarray:
        return (self.predict_proba(X)[:, 1] >= 0.5).astype(int)

    def compute_integrated_gradients(
        self, x_row: np.ndarray, x_baseline: np.ndarray, steps: int = 16
    ) -> tuple[np.ndarray, float]:
        """Compute path-integrated gradient attributions in log-odds space."""
        assert self.net_ is not None
        self.net_.eval()

        x = torch.tensor(np.asarray(x_row, dtype=np.float32).reshape(1, -1))
        base = torch.tensor(np.asarray(x_baseline, dtype=np.float32).reshape(1, -1))

        with torch.no_grad():
            base_logit = float(self.net_(base).item())

        alphas = torch.linspace(0.0, 1.0, steps).view(-1, 1)
        interpolated = (base + alphas * (x - base)).requires_grad_(True)
        logits = self.net_(interpolated).sum()
        grads = torch.autograd.grad(logits, interpolated)[0]
        avg_grads = grads.mean(dim=0, keepdim=True)
        attributions = ((x - base) * avg_grads).squeeze(0).detach().numpy()
        return np.asarray(attributions, dtype=float), base_logit


class TabularAutoencoder(nn.Module):
    """Symmetric neural autoencoder for unsupervised behavioral anomaly detection."""

    def __init__(self, input_dim: int, latent_dim: int = 8) -> None:
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Linear(input_dim, 24),
            nn.SiLU(),
            nn.Linear(24, latent_dim),
        )
        self.decoder = nn.Sequential(
            nn.Linear(latent_dim, 24),
            nn.SiLU(),
            nn.Linear(24, input_dim),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.decoder(self.encoder(x))


class PyTorchAutoencoderDetector:
    """Computes normalized reconstruction error anomaly scores using PyTorch."""

    def __init__(self, latent_dim: int = 8, epochs: int = 18, batch_size: int = 512, random_state: int = 42) -> None:
        self.latent_dim = latent_dim
        self.epochs = epochs
        self.batch_size = batch_size
        self.random_state = random_state
        self.net_: TabularAutoencoder | None = None
        self.threshold_95_: float = 1.0

    def fit(self, X: np.ndarray) -> "PyTorchAutoencoderDetector":
        torch.manual_seed(self.random_state)
        X_arr = np.asarray(X, dtype=np.float32)
        X_t = torch.from_numpy(X_arr)
        self.net_ = TabularAutoencoder(input_dim=X_arr.shape[1], latent_dim=self.latent_dim)

        optimizer = torch.optim.AdamW(self.net_.parameters(), lr=5e-3, weight_decay=1e-4)
        criterion = nn.MSELoss()
        n = len(X_t)

        self.net_.train()
        for _ in range(self.epochs):
            perm = torch.randperm(n)
            for start in range(0, n, self.batch_size):
                idx = perm[start : start + self.batch_size]
                optimizer.zero_grad()
                recon = self.net_(X_t[idx])
                loss = criterion(recon, X_t[idx])
                loss.backward()
                optimizer.step()

        self.net_.eval()
        errors = self.reconstruction_errors(X_arr)
        self.threshold_95_ = float(np.percentile(errors, 95)) or 1.0
        return self

    def reconstruction_errors(self, X: np.ndarray) -> np.ndarray:
        assert self.net_ is not None
        self.net_.eval()
        X_t = torch.tensor(np.asarray(X, dtype=np.float32), dtype=torch.float32)
        with torch.no_grad():
            recon = self.net_(X_t)
            mse = ((X_t - recon) ** 2).mean(dim=1).numpy()
        return np.asarray(mse, dtype=float)

    def anomaly_flags(self, X: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        errors = self.reconstruction_errors(X)
        norm_scores = np.clip(errors / self.threshold_95_, 0.0, 3.0)
        flags = (errors > self.threshold_95_).astype(int)
        return norm_scores, flags
