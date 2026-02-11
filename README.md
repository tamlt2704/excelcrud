# excelcrud

## Setup with uv

```bash
# Install uv
curl -LsSf https://astral.sh/uv/install.sh | sh

# Initialize project
uv init

# Create virtual environment with specific Python version
uv venv --python 3.11

# Activate virtual environment
source .venv/bin/activate  # Linux/macOS
# .venv\Scripts\activate  # Windows

# Add dependencies
uv add package-name

# Install dependencies from pyproject.toml
uv sync
```