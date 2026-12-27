.PHONY: help test test-backend build build-frontend dev-backend dev-frontend up down logs reset-db

help:
	@echo "RBAC Graph Auditor — common tasks"
	@echo "  make test          Run backend JUnit tests (H2 in-memory)"
	@echo "  make build         Build backend jar and frontend production bundle"
	@echo "  make dev-backend   Run Spring Boot on :8080 (needs local PostgreSQL)"
	@echo "  make dev-frontend  Run Vite on :5173 (proxies /api to :8080)"
	@echo "  make up            Start db + backend + frontend with Docker Compose (:3000)"
	@echo "  make down          Stop the Compose stack"
	@echo "  make logs          Follow Compose logs"
	@echo "  make reset-db      Drop all local tables/data and re-run Flyway on next boot"

test: test-backend

test-backend:
	cd backend && mvn -q test

build: test-backend build-frontend

build-frontend:
	cd frontend && npm run build

dev-backend:
	cd backend && mvn spring-boot:run

dev-frontend:
	cd frontend && npm run dev

up:
	docker compose up --build -d

down:
	docker compose down

logs:
	docker compose logs -f

reset-db:
	psql -h $${PGHOST:-localhost} -U $${PGUSER:-app} -d $${PGDATABASE:-rbac_auditor} \
		-c "DROP SCHEMA public CASCADE; CREATE SCHEMA public AUTHORIZATION rbac; GRANT ALL ON SCHEMA public TO rbac;"
