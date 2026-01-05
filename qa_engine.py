from langchain_community.document_loaders import PyPDFLoader
from langchain_community.vectorstores import FAISS
from langchain_community.embeddings import HuggingFaceEmbeddings
from langchain_community.llms import Ollama
from langchain_core.prompts import PromptTemplate


DB_FAISS_PATH = "embeddings/vector_store"

def load_llm():
    try:
        import ollama
        models_info = ollama.list()
        
        # Handle object structure from ollama library
        model_names = []
        if hasattr(models_info, 'models'):
             # If it's an object with .models attribute
            for m in models_info.models:
                # m is likely a Model object with .model attribute
                model_names.append(getattr(m, 'model', str(m)))
        elif isinstance(models_info, dict) and 'models' in models_info:
            # Fallback for dict response
            for m in models_info['models']:
                 if isinstance(m, dict):
                     model_names.append(m.get('model') or m.get('name'))
                 else:
                     model_names.append(getattr(m, 'model', str(m)))
        
        print(f"Available Ollama models: {model_names}")
        
        # Priority list
        priorities = ["mistral", "llama2", "tinyllama", "gemma"]
        
        selected_model = None
        
        # 1. Try to find exact match or match ignoring tag
        for priority in priorities:
            for name in model_names:
                if name and name.startswith(priority):
                    selected_model = name
                    break
            if selected_model:
                break
        
        # 2. If no priority model found, pick the first available
        if not selected_model and model_names:
            selected_model = model_names[0]
            
        if selected_model:
            print(f"Using Ollama model: {selected_model}")
            return Ollama(model=selected_model)
        else:
            return Ollama(model="mistral")
            
    except Exception as e:
        print(f"Error loading model list: {e}. Defaulting to mistral.")
        return Ollama(model="mistral")

def load_vector_store():
    # Load embeddings
    embeddings = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")
    # Load vector store
    try:
        db = FAISS.load_local(DB_FAISS_PATH, embeddings, allow_dangerous_deserialization=True)
        return db
    except Exception as e:
        return None

def get_qa_chain(db, llm):
    retriever = db.as_retriever(search_kwargs={'k': 3})
    
    prompt_template = """
    You are a helpful assistant.
    Answer the question ONLY using the context below.
    If the answer is not present in the context, politely say you don't know.
    
    Context:
    {context}
    
    Question:
    {question}
    
    Answer in a friendly, natural tone:
    """
    
    prompt = PromptTemplate(
        template=prompt_template,
        input_variables=['context', 'question']
    )
    
    # Simple chain using LCEL or manually
    # For compatibility with older langchain versions used in requirements, we can keep it simple
    return retriever

def answer_question(vectorstore, llm, question):
    if not vectorstore:
         return "Error: Vector store not found. Please run ingest.py."
    
    docs = vectorstore.similarity_search(question, k=3)
    
    if not docs:
        return "I’m sorry, this information isn’t available in the provided document."

    context = "\n".join([doc.page_content for doc in docs])
    
    prompt = f"""
You are a helpful assistant.
Answer the question ONLY using the context below.
If the answer is not present regarding the specific details asked, politely say you don't know. Do not hallucinate.

Context:
{context}

Question:
{question}

Answer in a friendly, natural tone:
"""
    try:
        response = llm.invoke(prompt)
        return response
    except Exception as e:
        return f"⚠️ **Connection Error**: Could not connect to Ollama. \n\nPlease ensure Ollama is running (`ollama serve`) and the Mistral model is downloaded (`ollama pull mistral`).\n\nError details: `{e}`"

# Deprecated single function, kept for backward compatibility if needed, but we will update app.py
def ask_chatbot(question):
    llm = load_llm()
    db = load_vector_store()
    return answer_question(db, llm, question)
