# Document-Grounded AI Chatbot

A human-like conversational AI that answers questions based on a single provided document.

## 🚀 Setup & Installation

### 1. Prerequisites
- **Python 3.8+**
- **Ollama** installed and running.
  - Install from [ollama.ai](https://ollama.ai/)
  - Pull the Mistral model: `ollama pull mistral`

### 2. Install Dependencies
```bash
pip install -r requirements.txt
```

### 3. Prepare Your Data
- Place your source document (PDF) in the `data/` directory.
- Rename it to `source_document.pdf` (or update `ingest.py` accordingly).

### 4. Ingest Data
Process the document to create vector embeddings:
```bash
python ingest.py
```
This will create a `vector_store` index in the `embeddings/` folder.

### 5. Run the Chatbot
Start the Streamlit interface:
```bash
streamlit run app.py
```

## 🧠 How it Works
1.  **Ingestion**: `ingest.py` splits the PDF into chunks and saves them as FAISS vector embeddings.
2.  **Retrieval**: `qa_engine.py` searches these embeddings for relevant content when you ask a question.
3.  **Generation**: The Mistral model (via Ollama) generates a human-like answer using *only* the retrieved context.
