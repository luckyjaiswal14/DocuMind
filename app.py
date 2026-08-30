import streamlit as st
import qa_engine
import ingest
import os
import shutil

# --- Setup & Config ---
st.set_page_config(page_title="DocuMind AI", page_icon="📄", layout="wide")

# Apply custom styling overriding elements slightly
st.markdown("""
<style>
.stApp {
    font-family: "sans serif";
}
.stChatMessage {
    border-radius: 10px;
}
</style>
""", unsafe_allow_html=True)

# Helper for Secrets
def get_gemini_key():
    try:
        return st.secrets.get("GEMINI_API_KEY")
    except:
        return None

@st.cache_resource
def init_resources():
    vector_store = qa_engine.load_vector_store()
    return vector_store, None

def main():
    st.sidebar.title("☁️ / 💻 Inference Mode")
    
    gemini_key = get_gemini_key()
    mode_options = ["Cloud Mode (Gemini)"] if gemini_key else []
    mode_options.append("Local Mode (Ollama)")
    
    # Auto-select Cloud if key is present, else Local
    selected_mode = st.sidebar.radio("Select Processing Mode", mode_options)
    
    if selected_mode == "Cloud Mode (Gemini)":
        st.sidebar.success("✅ Connected to Gemini API")
    else:
        st.sidebar.info("ℹ️ Using local Ollama inference. Make sure `ollama serve` is running.")

    st.sidebar.markdown("---")
    
    # --- Main Resource Loading ---
    startup_vector_store, init_error = init_resources()

    if "vector_store" not in st.session_state:
        st.session_state.vector_store = startup_vector_store
    
    if "messages" not in st.session_state:
        st.session_state.messages = []

    # --- Sidebar: Document Upload ---
    st.sidebar.title("📂 Documents")
    uploaded_file = st.sidebar.file_uploader("Upload PDF / TXT / MD", type=["pdf", "txt", "md"])
    
    if uploaded_file:
        if st.sidebar.button("Process Document"):
            with st.spinner("Processing & Ingesting..."):
                try:
                    data_path = "data"
                    if not os.path.exists(data_path):
                        os.makedirs(data_path)
                    
                    file_path = os.path.join(data_path, uploaded_file.name)
                    with open(file_path, "wb") as f:
                        f.write(uploaded_file.getbuffer())
                    
                    # Ingest
                    new_db = ingest.embed_document(file_path)
                    st.session_state.vector_store = new_db
                    st.session_state.messages = [] # Clear chat on new doc
                    st.sidebar.success("Done! Chat cleared.")
                except Exception as e:
                    st.sidebar.error(f"Ingestion failed: {e}")

    st.sidebar.markdown("---")
    if st.sidebar.button("🗑️ Clear Chat History"):
        st.session_state.messages = []
        st.rerun()

    # --- Main Chat Interface ---
    st.title("📄 DocuMind AI")
    st.caption("Your documents. Your knowledge. One intelligent conversation.")

    if not st.session_state.vector_store:
        st.info("👋 Welcome! Please upload a document in the sidebar to get started.")

    # Display Chat History
    for message in st.session_state.messages:
        with st.chat_message(message["role"]):
            st.markdown(message["content"])

    # Chat Input
    if prompt := st.chat_input("Ask about your document..."):
        
        # 1. Add User Message
        st.session_state.messages.append({"role": "user", "content": prompt})
        with st.chat_message("user"):
            st.markdown(prompt)

        if not st.session_state.vector_store:
            warning_msg = "⚠️ **No documents found.** Please upload a file to begin."
            with st.chat_message("assistant"):
                st.warning(warning_msg)
            st.session_state.messages.append({"role": "assistant", "content": warning_msg})
            return

        # 3. Generate Response
        with st.chat_message("assistant"):
            with st.spinner("Analyzing document..."):
                if selected_mode == "Cloud Mode (Gemini)":
                    response = qa_engine.answer_question_gemini(st.session_state.vector_store, prompt, gemini_key)
                else:
                    response = qa_engine.answer_question_ollama(st.session_state.vector_store, prompt)
                
                st.markdown(response)

        # 4. Save Assistant Message
        st.session_state.messages.append({"role": "assistant", "content": response})

if __name__ == "__main__":
    main()
