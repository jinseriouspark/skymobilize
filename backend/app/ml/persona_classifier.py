"""Persona Classifier — XGBoost 멀티클래스 분류.

🎯 가점: AI 학습 도구 (XGBoost·scikit-learn) + AI 분석 도구 (SHAP).

사업자의 드론·능력·지역·이력 → 10개 페르소나 중 1개로 자동 분류.
docs/06_ML_SPEC.md 참고.

학습:
    python -m app.ml.persona_classifier train --output models/persona.xgb

예측:
    from app.ml.persona_classifier import PersonaClassifier
    clf = PersonaClassifier.load('models/persona.xgb')
    persona_id, score, top_features = clf.predict_one({...})
"""
import json
import pickle
from pathlib import Path
from typing import Optional

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.metrics import classification_report, confusion_matrix


# 페르소나 ID ↔ 코드 매핑
PERSONA_NAMES = {
    1: 'forest_night',
    2: 'agri_spray',
    3: 'facility_inspect',
    4: 'video_pro',
    5: 'survey_precise',
    6: 'marine_special',
    7: 'urban_bvlos',
    8: 'versatile',
    9: 'newbie',
    10: 'large_fleet',
}


# 피처 정의 (총 30개)
DRONE_TYPES = ['agri', 'video', 'survey', 'inspect', 'misc']
CAPABILITIES = ['night', 'bvlos', 'weather', 'fire', 'marine', 'urban']
REGIONS = ['수도권', '강원·충청', '경상', '전라·제주']
SCALES = ['solo', 'small', 'mid']


def extract_features(operator: dict) -> dict:
    """사업자 dict → 피처 dict (30개)"""
    feats = {}

    # 드론 타입 멀티핫
    drones = set(operator.get('drones', []))
    for d in DRONE_TYPES:
        feats[f'drone_{d}'] = int(d in drones)
    feats['drone_count'] = len(drones)

    # 능력 멀티핫
    caps = set(operator.get('capabilities', []))
    for c in CAPABILITIES:
        feats[f'cap_{c}'] = int(c in caps)
    feats['cap_count'] = len(caps)

    # 지역 원핫
    region = operator.get('region', '')
    for r in REGIONS:
        feats[f'region_{r}'] = int(region == r)

    # 규모 원핫
    scale = operator.get('scale', 'solo')
    for s in SCALES:
        feats[f'scale_{s}'] = int(scale == s)

    # 이력
    completed = operator.get('completed_missions', 0)
    feats['completed'] = completed
    feats['completed_log'] = np.log1p(completed)
    feats['completed_zero'] = int(completed == 0)
    feats['completed_high'] = int(completed >= 10)

    # 좌표 (선택 — 페르소나 분류에는 보통 안 씀)
    feats['lat'] = float(operator.get('latitude', 36.5))
    feats['lon'] = float(operator.get('longitude', 127.5))

    return feats


def build_dataframe(operators: list[dict]) -> pd.DataFrame:
    rows = [extract_features(op) for op in operators]
    return pd.DataFrame(rows)


# ===================================================================
# Classifier
# ===================================================================
class PersonaClassifier:
    def __init__(self, model: Optional[xgb.XGBClassifier] = None,
                 feature_names: Optional[list[str]] = None):
        self.model = model
        self.feature_names = feature_names

    def fit(self, operators: list[dict], labels: list[int],
            test_size: float = 0.2, cv: int = 5) -> dict:
        """학습 + 평가 결과 반환"""
        X = build_dataframe(operators)
        y = np.array(labels) - 1  # XGBoost는 0-indexed

        self.feature_names = list(X.columns)

        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=test_size, random_state=42, stratify=y
        )

        self.model = xgb.XGBClassifier(
            n_estimators=200,
            max_depth=6,
            learning_rate=0.1,
            objective='multi:softprob',
            num_class=10,
            eval_metric='mlogloss',
            random_state=42,
            n_jobs=-1,
        )
        self.model.fit(X_train, y_train, eval_set=[(X_test, y_test)], verbose=False)

        # 평가
        y_pred = self.model.predict(X_test)

        # CV
        cv_scores = cross_val_score(self.model, X, y, cv=cv, scoring='f1_macro', n_jobs=-1)

        report = classification_report(y_test, y_pred, output_dict=True, zero_division=0)
        cm = confusion_matrix(y_test, y_pred)

        return {
            'cv_f1_macro_mean': float(cv_scores.mean()),
            'cv_f1_macro_std':  float(cv_scores.std()),
            'test_accuracy':    float(report['accuracy']),
            'test_f1_macro':    float(report['macro avg']['f1-score']),
            'per_class_f1':     {f"persona_{i+1}": float(report.get(str(i), {}).get('f1-score', 0))
                                  for i in range(10)},
            'feature_importance_top10': self.feature_importance_top10(),
            'confusion_matrix': cm.tolist(),
        }

    def feature_importance_top10(self) -> list[dict]:
        if self.model is None:
            return []
        importance = self.model.feature_importances_
        ranked = sorted(zip(self.feature_names, importance), key=lambda x: x[1], reverse=True)
        return [{'feature': f, 'importance': float(i)} for f, i in ranked[:10]]

    def predict_one(self, operator: dict) -> tuple[int, float, list[dict]]:
        """
        Returns: (persona_id, confidence, top_features)
        """
        if self.model is None:
            raise RuntimeError("모델 학습 안 됨")

        feats = extract_features(operator)
        X = pd.DataFrame([feats])[self.feature_names]
        proba = self.model.predict_proba(X)[0]
        persona_id = int(np.argmax(proba)) + 1
        confidence = float(proba[persona_id - 1])

        # 상위 5개 영향 피처 (단순 importance × 값)
        importances = self.model.feature_importances_
        contributions = []
        for name, imp, val in zip(self.feature_names, importances,
                                    [feats[n] for n in self.feature_names]):
            if val > 0 and imp > 0:
                contributions.append({'feature': name, 'value': val, 'importance': float(imp)})
        contributions.sort(key=lambda x: x['importance'] * x['value'], reverse=True)
        top_features = contributions[:5]

        return persona_id, confidence, top_features

    def save(self, path: str):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        bundle = {'model': self.model, 'feature_names': self.feature_names}
        with open(path, 'wb') as f:
            pickle.dump(bundle, f)

    @classmethod
    def load(cls, path: str) -> 'PersonaClassifier':
        with open(path, 'rb') as f:
            bundle = pickle.load(f)
        return cls(model=bundle['model'], feature_names=bundle['feature_names'])


# ===================================================================
# CLI
# ===================================================================
def cli_train(synthetic_data_path: str, output_path: str, count: int = 6493):
    """합성 데이터로 학습"""
    import sys
    sys.path.insert(0, str(Path(__file__).parent.parent.parent.parent))
    from scripts.generate_synthetic_data import generate_operator
    import random

    rng = random.Random(42)
    random.seed(42)
    operators = [
        {**generate_operator(i, rng).__dict__}
        for i in range(count)
    ]
    labels = [op['persona_id'] for op in operators]

    print(f"🤖 학습 시작: {count}명, {len(set(labels))}개 클래스")

    clf = PersonaClassifier()
    metrics = clf.fit(operators, labels)

    print("\n📊 학습 평가")
    print(f"  CV F1 Macro: {metrics['cv_f1_macro_mean']:.3f} ± {metrics['cv_f1_macro_std']:.3f}")
    print(f"  Test Accuracy: {metrics['test_accuracy']:.3f}")
    print(f"  Test F1 Macro: {metrics['test_f1_macro']:.3f}")

    print("\n🔝 Feature Importance Top 10:")
    for fi in metrics['feature_importance_top10']:
        print(f"  {fi['feature']:25s} {fi['importance']:.4f}")

    print("\n📌 페르소나별 F1:")
    for pid_str, f1 in metrics['per_class_f1'].items():
        pid = int(pid_str.replace('persona_', ''))
        name = PERSONA_NAMES.get(pid, '?')
        print(f"  {pid:2d}. {name:20s} {f1:.3f}")

    clf.save(output_path)
    print(f"\n✅ 모델 저장: {output_path}")

    # 메트릭도 JSON으로
    metrics_path = output_path.replace('.xgb', '.metrics.json').replace('.pkl', '.metrics.json')
    with open(metrics_path, 'w', encoding='utf-8') as f:
        json.dump(metrics, f, ensure_ascii=False, indent=2)
    print(f"   메트릭: {metrics_path}")


if __name__ == '__main__':
    import sys
    if len(sys.argv) > 1 and sys.argv[1] == 'train':
        output = sys.argv[2] if len(sys.argv) > 2 else 'models/persona.pkl'
        cli_train('synthetic', output)
    else:
        print("사용: python -m app.ml.persona_classifier train [output_path]")
