# ClawdBot Web — Makefile
# Adapted from PicoClawd web/Makefile

.PHONY: all frontend backend studio studio-deps clean dev

STUDIO_DIR ?= ../openclawd-studio
CLAWD_TERMINAL_X_DIR ?= /Users/8bit/Downloads/clawd-terminal/X
STUDIO_NODE_MODULES_SOURCE ?= $(CLAWD_TERMINAL_X_DIR)/openclawd-studio/node_modules

all: frontend backend studio

# Build frontend (Vite + React)
frontend:
	cd frontend && npm install --cache .npm-cache && npm run build

# Build Go backend
backend:
	go build -o ../build/clawdbot-web ./backend/

# Build OpenClawd Studio (Next.js)
studio-deps:
	@if [ ! -d "$(STUDIO_DIR)" ]; then \
		echo "OpenClawd Studio source missing: $(STUDIO_DIR)"; \
		exit 1; \
	fi
	@if [ -e "$(STUDIO_DIR)/node_modules" ] || [ -L "$(STUDIO_DIR)/node_modules" ]; then \
		echo "OpenClawd Studio node_modules ready"; \
	elif [ -d "$(STUDIO_NODE_MODULES_SOURCE)" ]; then \
		ln -s "$(STUDIO_NODE_MODULES_SOURCE)" "$(STUDIO_DIR)/node_modules"; \
	else \
		cd "$(STUDIO_DIR)" && npm ci --cache .npm-cache --no-audit --no-fund; \
	fi

studio: studio-deps
	cd "$(STUDIO_DIR)" && npm run build

# Dev mode — run both frontend and backend
dev:
	@echo "Starting ClawdBot Web Console..."
	@echo "Frontend: http://localhost:5173"
	@echo "Backend:  http://localhost:18800"
	cd frontend && npm run dev &
	go run ./backend/

# Cross-compile backend for ARM64 (Orin Nano)
orin:
	GOOS=linux GOARCH=arm64 go build -o ../build/clawdbot-web-orin ./backend/

clean:
	rm -rf frontend/dist frontend/node_modules frontend/.npm-cache
	rm -rf "$(STUDIO_DIR)/.next" "$(STUDIO_DIR)/.npm-cache"
	rm -f ../build/clawdbot-web ../build/clawdbot-web-orin
