import os
import streamlit as st
from langchain_community.vectorstores import FAISS
from langchain_huggingface import HuggingFaceEmbeddings

DB_FAISS_PATH = "embeddings/vector_store"

def load_vector_store():
    embeddings = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")
    try:
        db = FAISS.load_local(DB_FAISS_PATH, embeddings, allow_dangerous_deserialization=True)
        return db
    except Exception as e:
        return None

def answer_question_ollama(vectorstore, question):
    from ollama import Client
    
    docs = vectorstore.similarity_search(question, k=5)
    if not docs:
        return "I'm sorry, this information isn't available in the provided document."

    context = "\n".join([doc.page_content for doc in docs])
    
    prompt = f"""You are a helpful AI assistant.
Answer the question using strictly and ONLY the context below.
If the answer is not in the context, say "I cannot answer this based on the provided document."

Context:
{context}

Question:
{question}

Answer:"""
    
    try:
        # Using default localhost
        client = Client(host='http://localhost:11434')
        response = client.generate(model='mistral', prompt=prompt)
        return response['response']
    except Exception as e:
        return f"⚠️ Error connecting to Ollama: {str(e)}"

def answer_question_gemini(vectorstore, question, api_key):
    from google import genai
    
    docs = vectorstore.similarity_search(question, k=5)
    if not docs:
        return "I'm sorry, this information isn't available in the provided document."

    context = "\n".join([doc.page_content for doc in docs])
    
    prompt = f"""You are a helpful AI assistant.
Answer the question using strictly and ONLY the context below.
If the answer is not in the context, say "I cannot answer this based on the provided document."

Context:
{context}

Question:
{question}

Answer:"""
    
    try:
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model="gemini-2.5-flash-lite",
            contents=prompt
        )
        return response.text
    except Exception as e:
        return f"⚠️ Error connecting to Gemini API: {str(e)}"
