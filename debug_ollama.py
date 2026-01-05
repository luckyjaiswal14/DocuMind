
import ollama
try:
    models = ollama.list()
    print("Ollama Models Raw:", models)
    if 'models' in models:
        print("Model Names:", [m['name'] for m in models['models']])
    else:
        print("No 'models' key found.")
except Exception as e:
    print("Error:", e)
