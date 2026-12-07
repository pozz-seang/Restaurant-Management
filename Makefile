# REMOTE_HOST := vid@100.90.216.73
REMOTE_HOST := vid@vid.com
REMOTE_DIR  := /home/vid/restaurant-management

.PHONY: deploy logs restart rollback backend frontend

# deploy:
# 	tar --exclude-from=.gitignore -czf - . | ssh $(REMOTE_HOST) "mkdir -p $(REMOTE_DIR) && cd $(REMOTE_DIR) && tar -xzf - && docker compose up -d --build --force-recreate --no-deps"
deploy:
	tar -czvf - --exclude='./node_modules' --exclude='./*/node_modules' --exclude='./.git' --exclude='./frontend/dist' --exclude='./backend/dist' --exclude='./.env' . | ssh -T $(REMOTE_HOST) "set -e; mkdir -p $(REMOTE_DIR); cd $(REMOTE_DIR); tar -xzf -; docker compose up -d --build --force-recreate --no-deps"


logs:
	ssh -t $(REMOTE_HOST) "cd $(REMOTE_DIR) && docker compose logs -f --tail=100"

restart:
	ssh $(REMOTE_HOST) "cd $(REMOTE_DIR) && docker compose restart"

rollback:
	ssh $(REMOTE_HOST) "cd $(REMOTE_DIR) && tar -xzf $(BACKUP_DIR)/previous.tar.gz && docker compose up -d --build --force-recreate"

backend:
	pnpm dev:backend

frontend:
	pnpm dev:frontend