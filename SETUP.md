# W2 환경 셋업 가이드

> **목표**: 진슬님 컴퓨터에 PostgreSQL + Python 환경 구성하고
> 합성 데이터 6,493명 시드까지 완료.
>
> **소요 시간**: 약 1시간
>
> **W1 인터뷰·데이터 신청 답 기다리는 동안 진행 가능.**

---

## 1. PostgreSQL 준비 (택 1)

### 옵션 A. Supabase ⭐ (추천)
진슬님 newsreads 등에서 이미 사용 중인 환경.

1. https://supabase.com 접속 → 새 프로젝트
2. 프로젝트 이름: `skymobilize`
3. 리전: Northeast Asia (Seoul)
4. DB 비밀번호 설정
5. 프로젝트 생성 완료 후 → Settings → Database → **Connection string** (URI) 복사
6. `.env` 에 박기:
```
DATABASE_URL=postgresql://postgres.[ref]:[password]@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres
```

### 옵션 B. 로컬 PostgreSQL
Mac:
```bash
brew install postgresql@15
brew services start postgresql@15
createdb skymobilize
```

Windows: Postgres.app 설치 → 새 DB `skymobilize` 생성

`.env`:
```
DATABASE_URL=postgresql://localhost:5432/skymobilize
```

### 옵션 C. Docker
```bash
docker run -d \
  --name skymobilize-postgres \
  -e POSTGRES_DB=skymobilize \
  -e POSTGRES_PASSWORD=skymobilize \
  -p 5432:5432 \
  postgres:15-alpine
```

`.env`:
```
DATABASE_URL=postgresql://postgres:skymobilize@localhost:5432/skymobilize
```

---

## 2. 스키마 적용

받은 `migrations/001_init_schema.sql` 적용.

### Supabase
1. Supabase 대시보드 → SQL Editor → New query
2. `001_init_schema.sql` 파일 내용 전체 복붙
3. **Run** 클릭
4. 결과: `Success. No rows returned`

### 로컬·Docker
```bash
psql $DATABASE_URL -f backend/migrations/001_init_schema.sql
```

### 검증
```bash
psql $DATABASE_URL -c "SELECT 'personas' AS t, COUNT(*) FROM personas UNION ALL SELECT 'agencies', COUNT(*) FROM agencies;"
```

기대 결과:
```
    t     | count
----------+-------
 personas |    10
 agencies |     6
```

---

## 3. Python 환경

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate

pip install -r requirements.txt
```

`requirements.txt` 생성:
```bash
cat > requirements.txt <<'EOF'
fastapi>=0.115.0
uvicorn[standard]>=0.32.0
pydantic>=2.9.0
pydantic-settings>=2.5.0
sqlalchemy>=2.0.36
asyncpg>=0.29.0
psycopg2-binary>=2.9.9
httpx>=0.27.2
python-dotenv>=1.0.0
EOF
```

---

## 4. 합성 데이터 시드

### 4.1 SQL 생성 (PostgreSQL용)
```bash
cd scripts
python3 generate_synthetic_data.py --count 6493 --output ../backend/migrations/002_seed_data.sql
```

### 4.2 적용
```bash
# Supabase: SQL Editor에 붙여넣기
# 또는 로컬:
psql $DATABASE_URL -f backend/migrations/002_seed_data.sql
```

### 4.3 검증
```bash
psql $DATABASE_URL -c "
SELECT
  (SELECT COUNT(*) FROM operators) AS operators,
  (SELECT COUNT(*) FROM scenarios) AS scenarios,
  (SELECT COUNT(*) FROM personas) AS personas,
  (SELECT COUNT(*) FROM agencies) AS agencies;
"
```

기대 결과:
```
 operators | scenarios | personas | agencies
-----------+-----------+----------+----------
      6493 |        10 |       10 |        6
```

---

## 5. FastAPI 서버 실행

```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

브라우저:
- http://localhost:8000/health → `{"status":"ok"}`
- http://localhost:8000/docs → OpenAPI 문서

---

## 6. 매칭 API 테스트

```bash
# 시나리오 1번 (강원 평창 산불) 매칭
curl -X POST http://localhost:8000/api/v1/scenarios/1/match \
  -H "Content-Type: application/json" \
  -d '{"top_n": 5}'
```

기대 결과: 적합도 70+ 사업자 5명, 응답 시간 1~3초.

---

## 7. 자주 막히는 곳

### A. PostgreSQL 연결 안 됨
- Supabase: pooler 포트 6543 vs 다이렉트 5432 확인
- 로컬: `pg_isready` 확인. 비밀번호·소켓 권한
- Docker: `docker ps` 로 컨테이너 살아있는지

### B. 스키마 적용 시 권한 오류
- Supabase: 기본 `postgres` 유저로 실행
- 로컬: superuser 또는 DB 소유자

### C. UTF-8 깨짐
- `.env` 파일 인코딩 확인 (UTF-8)
- DB 생성 시: `CREATE DATABASE skymobilize ENCODING 'UTF8';`

### D. 한글 정렬 이상
- locale: `ko_KR.UTF-8` 권장. 시제품에는 무관.

### E. asyncpg 드라이버 오류
```bash
pip install asyncpg --upgrade
```
DATABASE_URL 형식: `postgresql+asyncpg://...`

---

## 8. 다음 단계 (W2 본격 작업)

이 셋업이 끝나면 W2 본격 작업 가능:
- ✅ DB + 합성 데이터 6,493명 준비됨
- ⬜ FastAPI 매칭 API 작동 확인
- ⬜ 단위 테스트 5개
- ⬜ 매칭 응답 시간 < 3초 측정
- ⬜ Persona Classifier ML 모델 학습 (옵션)

---

## 진슬님이 막히면

각 단계별로 막히는 부분 알려주시면 즉시 도움. 특히:
- Supabase 연결 문자열 형식
- PostgreSQL 권한 오류
- 합성 데이터 시드 후 분포 확인 쿼리
