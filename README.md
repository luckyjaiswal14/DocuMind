# DocuMind - Intelligent Document Intelligence & RAG Assistant

DocuMind is a production-grade document QA system that supports hybrid RAG (dense + sparse retrieval), CrossEncoder reranking, advanced document parsing via Docling, and a polished Next.js user interface. It works entirely locally to protect your data privacy.

## Features
- **Next.js 14 Frontend**: Modern, responsive React application.
- **FastAPI Backend**: High-performance async Python backend.
- **Advanced RAG Pipeline**:
  - **Parsing**: Uses `docling` to extract text from PDFs, DOCX, and more while preserving structure.
  - **Hybrid Search**: Combines semantic embeddings (`BGE-small-en-v1.5`) and BM25 sparse vectors in **Qdrant**.
  - **Reranking**: Uses `CrossEncoder` (`ms-marco`) to accurately sort relevant chunks.
  - **Generation**: Powered by local LLMs via `Ollama` with strict citation formatting.
- **Citations**: LLM responses explicitly link back to the source chunks.

## Prerequisites
- Python 3.10+
- Node.js 18+
- [Ollama](https://ollama.com/) (running locally)
- Docker (optional, but recommended for production Postgres/Qdrant)

## Quick Start

### 1. Setup Backend
```bash
# Set up Python environment
python3 -m venv .venv
source .venv/bin/activate

# Install dependencies (requires network)
pip install -r backend/requirements.txt

# Create .env
echo "DATABASE_URL=sqlite:///./documind.db" > backend/.env
echo "QDRANT_URL=local" >> backend/.env
echo "OLLAMA_URL=http://localhost:11434" >> backend/.env
echo "LLM_MODEL=mistral" >> backend/.env

# Pull the mistral model (if not already downloaded)
ollama pull mistral

# Start the FastAPI server
cd backend
uvicorn main:app --reload
```

### 2. Setup Frontend
```bash
# In a new terminal tab
cd frontend
npm install
npm run dev
```

### 3. Usage
1. Open `http://localhost:3000`
2. Upload a PDF using the Sidebar
3. Wait for the file to process (docling parsing + Qdrant embedding)
4. Ask questions in the chat!

## RAG Evaluation (Phase 5)
To evaluate the RAG pipeline using Ragas:
1. Create an evaluation dataset of QA pairs.
2. Provide it to `ragas` along with your Qdrant context chunks to calculate Faithfulness and Answer Relevance metrics.
