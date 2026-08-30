import os
from langchain_community.document_loaders import PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_community.vectorstores import FAISS



DATA_DIR = "data"
DB_FAISS_PATH = "embeddings/vector_store"

def embed_document(file_path):
    print(f"Processing {file_path}...")

    documents = []
    if file_path.endswith('.pdf'):
        loader = PyPDFLoader(file_path)
        documents = loader.load()
    else:
        # Load text or md files
        from langchain_community.document_loaders import TextLoader
        loader = TextLoader(file_path)
        documents = loader.load()

    print("Cleaning text...")
    import re
    for doc in documents:
        # 1. Normalize whitespace (tabs, newlines -> space)
        content = " ".join(doc.page_content.split())
        # 2. Remove non-printable characters
        content = re.sub(r'[^\x20-\x7E]', '', content)
        # 3. Remove excessive dashes or underscores (often used for formatting)
        content = re.sub(r'[-_]{3,}', ' ', content)
        # 4. Remove "Page X" footers (approximate pattern)
        content = re.sub(r'Page \d+', '', content, flags=re.IGNORECASE)
        
        doc.page_content = content.strip()

    print("Splitting text...")
    text_splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)
    texts = text_splitter.split_documents(documents)

    print("Creating embeddings...")
    # Use the new updated class if available, but stick to what works for now to avoid breaking changes
    # We suppress the warning in the output usually
    embeddings = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")

    print("Creating vector store...")
    db = FAISS.from_documents(texts, embeddings)
    db.save_local(DB_FAISS_PATH)
    
    print(f"Vector store saved to {DB_FAISS_PATH}")
    return db

def create_vector_db():
    if not os.path.exists(DATA_DIR):
        os.makedirs(DATA_DIR)

    # Check for documents
    files = [f for f in os.listdir(DATA_DIR) if f.endswith(('.pdf', '.txt', '.md'))]
    
    if not files:
        print("No document found. Creating a sample one...")
        sample_path = os.path.join(DATA_DIR, "source_document.txt")
        with open(sample_path, "w") as f:
            f.write("""
Overview of the ChatBot Project
This project is a document-grounded AI assistant designed to answer questions based strictly on provided documents.
It utilizes Retrieval-Augmented Generation (RAG) to fetch relevant context before answering.
Key Technologies:
- Python: The core programming language.
- Streamlit: For the user interface.
- LangChain: For the retrieval and chain logic.
- FAISS: For vector storage and similarity search.
- Ollama & Mistral: For the Local LLM inference.

This sample document ensures the system runs 'out of the box' even if you haven't added your own PDF yet.
            """)
        files = ["source_document.txt"]
        print(f"Created {sample_path}")

    source_file = files[0]
    file_path = os.path.join(DATA_DIR, source_file)
    embed_document(file_path)

if __name__ == "__main__":
    create_vector_db()
