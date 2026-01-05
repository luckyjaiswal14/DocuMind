import streamlit as st
import qa_engine
import ingest
import os

@st.cache_resource
def init_resources():
    llm = qa_engine.load_llm()
    vector_store = qa_engine.load_vector_store()
    return llm, vector_store

def main():
    st.set_page_config(page_title="Document AI Chatbot", page_icon="📄")

    st.title("📄 Document-Based AI Assistant")
    st.markdown("Ask questions based on the provided document.")
    
    # Initialize resources
    try:
        llm, startup_vector_store = init_resources()
    except Exception as e:
        st.error(f"Error initializing resources: {e}")
        return

    # Use session state to store the current vector store, 
    # so we can switch it dynamically without reloading the page entirely
    if "vector_store" not in st.session_state:
        st.session_state.vector_store = startup_vector_store

    # --- File Upload Section ---
    st.sidebar.title("Upload Document")
    uploaded_file = st.sidebar.file_uploader("Upload a PDF or TXT file", type=["pdf", "txt", "md"])
    
    if uploaded_file:
        # Check if we already processed this specific file to avoid re-processing on every interaction
        # For simplicity, we process if the user uploaded something new or just rely on manual caching logic
        # But here we will simpler: just process it. To avoid re-running on every keystroke, 
        # normally we check a file ID, but streamlit re-runs script on interaction.
        # We can use a button to confirm upload to avoid double processing.
        
        if st.sidebar.button("Process Document"):
            with st.spinner("Processing document..."):
                # Save file
                data_path = "data"
                if not os.path.exists(data_path):
                    os.makedirs(data_path)
                
                file_path = os.path.join(data_path, uploaded_file.name)
                with open(file_path, "wb") as f:
                    f.write(uploaded_file.getbuffer())
                
                # Ingest
                new_db = ingest.embed_document(file_path)
                
                # Update session state
                st.session_state.vector_store = new_db
                
                # Clear chat history for new context
                st.session_state.messages = []
                st.success("Document processed! Chat cleared.")

    if st.session_state.vector_store is None:
        st.warning("No vector store found. Please upload a document or run `ingest.py`.")

    # Session state for chat history
    if "messages" not in st.session_state:
        st.session_state.messages = []

    # Display chat messages from history on app rerun
    for message in st.session_state.messages:
        with st.chat_message(message["role"]):
            st.markdown(message["content"])

    # React to user input
    if prompt := st.chat_input("Ask a question related to the document"):
        # Display user message in chat message container
        st.chat_message("user").markdown(prompt)
        # Add user message to chat history
        st.session_state.messages.append({"role": "user", "content": prompt})

        with st.spinner("Thinking..."):
            if st.session_state.vector_store:
                response = qa_engine.answer_question(st.session_state.vector_store, llm, prompt)
            else:
                response = "System not ready. Please check if data is ingested."
        
        # Display assistant response in chat message container
        with st.chat_message("assistant"):
            st.markdown(response)
        
        # Add assistant response to chat history
        st.session_state.messages.append({"role": "assistant", "content": response})

if __name__ == "__main__":
    main()
