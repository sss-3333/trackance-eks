# Trackance EKS — application foundation

An EKS-oriented refactor of [Trackance ECS](https://github.com/sss-3333/ECS-project). This package is **only the application layer**; AWS infrastructure, Helm, Gateway API resources and Argo CD will be added separately.

The original planner used Express to serve its static UI and read/write `data.json`. This version preserves the existing purple planner aesthetic, four status values, UUID project IDs, client names and next actions, and adds an optional deadline. Its two containers can build and deploy independently.

## Structure

- `app/frontend/`: static HTML/CSS/JavaScript served by unprivileged NGINX (port 8080).
- `app/backend/`: Node.js/Express API (port 3000), PostgreSQL data access, sessions, migrations, seeding and tests.
- `compose.yaml`: optional local test environment with persistent PostgreSQL volume.
- `app/backend/migrations/001_initial.sql`: users, projects, sessions and indexes.

## Account model

Only two predefined application accounts exist: `admin` and `demo`. Both have the same permissions over their own projects; there is no privileged user-management UI. Passwords are salted scrypt hashes. PostgreSQL sessions survive backend restarts. Every project operation derives ownership from the verified session and constrains by `user_id`. Login is rate-limited per backend process; a shared limiter would be a future requirement for a multi-replica public deployment. The demo account is shared by anyone who knows its credentials, so only use synthetic demo data.

The initial migration creates an empty planner for each account. Old ECS data is **not** imported: its ownership was unspecified, and automatically exposing it to demo users would be inappropriate.

## Local development (optional)

Docker Compose v2 is required. The EKS deployment can instead use the two Dockerfiles directly.

1. Copy `.env.example` to `.env` (gitignored).
2. Set a strong PostgreSQL password, distinct admin and demo passwords (at least 12 bytes), and a random session secret of at least 32 bytes. Generate one with `openssl rand -hex 32`. Never commit real secrets.
3. Run:

```sh
docker compose up --build -d
docker compose ps
```

4. Visit http://localhost:8080 and log in with the chosen admin/demo credentials. Compose runs one database migration/seed job before starting the backend. The development NGINX config forwards `/api/` to the backend over the same origin; in EKS Gateway API handles that routing.
5. `docker compose down` removes containers but retains the database volume. Do not use `down -v` unless intentionally deleting local data.

## Planned EKS deployment configuration

| Component | Container port | Kubernetes service port |
| --- | --- | --- |
| frontend | 8080 | 80 |
| backend | 3000 | 3000 |

NGINX Gateway Fabric routes `/` to frontend and `/api` to backend; no path rewrite. Do not expose `/metrics`, `/health` or `/ready` through Gateway HTTPRoute; they are internal probe/scrape endpoints. Configure NetworkPolicy to permit only the appropriate Gateway and monitoring workloads to access backend and limit DB access to backend/migration workloads.

Backend env (set via ConfigMap and protected Secret; no passwords in Git):

| Name | Purpose |
| --- | --- |
| NODE_ENV | production |
| PGHOST / PGPORT / PGDATABASE | private RDS endpoint, 5432, trackance |
| PGUSER / PGPASSWORD | limited PostgreSQL runtime login (not RDS master) |
| PGSSL_CA_FILE | path to mounted trusted RDS CA bundle; verified TLS required in production |
| PGPOOL_MAX | default 5 |
| SESSION_SECRET | shared stable randomly generated secret |
| APP_ORIGIN | https://eks.trackance.co.uk (exact origin, no trailing slash) |
| TRUST_PROXY_HOPS | set after validating trusted Gateway proxy chain; normally 1 for direct NLB → Gateway → backend, only accept network traffic from that proxy |

Use a separate privileged migration connection to apply schema and seed via one Kubernetes Job (`node migrate.js && node seed.js`). Grant runtime permissions only on needed tables. Pass ADMIN_PASSWORD and DEMO_PASSWORD only to this Job. The seed is idempotent and intentionally never overwrites existing passwords. Run migrations before backend rollout and use a shared session secret across pods. RDS certificate bundle must be sourced from AWS and mounted; do not disable verification for production.

For RDS, restrict TCP 5432 with security groups and keep it private. A dedicated DB owner/migration account may create schema, while application runtime should be restricted to data operations. Example grants **after migration**, using your actual role name:

```sql
GRANT CONNECT ON DATABASE trackance TO trackance_app;
GRANT USAGE ON SCHEMA public TO trackance_app;
GRANT SELECT ON users TO trackance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON projects, sessions TO trackance_app;
```

Project IDs are generated in Node so runtime doesn't require identity sequence privileges for projects. Account seeding uses the migration identity.

## API

| Method | Path | Authentication |
| --- | --- | --- |
| POST | /api/login | Username/password; same-origin check |
| GET | /api/me | Session; returns CSRF token |
| POST | /api/logout | Session + X-CSRF-Token |
| GET | /api/projects | Session |
| POST | /api/projects | Session + X-CSRF-Token |
| PATCH | /api/projects/:id | Session + X-CSRF-Token |
| DELETE | /api/projects/:id | Session + X-CSRF-Token |
| GET | /health | Internal liveness |
| GET | /ready | Internal DB/schema readiness |
| GET | /metrics | Internal Prometheus metrics |

Payload uses original fields: `name`, `client`, `status`, `nextAction`, plus optional `deadline` (YYYY-MM-DD or empty string). The API never accepts client-supplied ownership.

## Tests

```sh
cd app/backend
npm ci
npm test
npm audit --omit=dev
```

The integration suite exercises login, CRUD, user isolation, CSRF, and session/project persistence after a backend restart. Supply PostgreSQL connection variables for a disposable, freshly created database named `trackance_test`, then run `RUN_DB_TESTS=1 npm run test:integration`. It refuses to run against any other DB name and refuses to seed a previously populated test DB. Never point tests at the real RDS database.

## Next phase

Terraform provisions EKS, ECR, RDS, VPC and IAM. GitHub Actions tests and scans both images then pushes immutable digests. Helm and Argo CD deploy from Git. Gateway API, ExternalDNS and CertManager provide HTTPS, and Prometheus/Grafana monitor the application and cluster.
