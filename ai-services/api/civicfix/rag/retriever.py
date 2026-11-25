"""
CivicFix Production Workflow RAG Retriever

Loads official municipal workflow documents strictly from ai-services/knowledge/workflows/
and supports both lightweight TF-IDF cosine similarity (default in memory-constrained
production) and all-MiniLM-L6-v2 dense embeddings.
"""

import threading
from pathlib import Path
from typing import List, Optional, Any
from api.civicfix.schemas.models import RetrievedDocument
from api.config import CIVICFIX_RAG_BACKEND

# Resolve ai-services/knowledge/workflows dynamically
DEFAULT_WORKFLOW_DIR = Path(__file__).resolve().parent.parent.parent.parent / "knowledge" / "workflows"
MODEL_NAME = "all-MiniLM-L6-v2"


class WorkflowRetriever:
    """Production workflow document retriever with configurable lightweight TF-IDF or dense backend."""

    _cached_model = None
    _cached_embeddings = None
    _cached_documents = None
    _cached_filenames = None
    _cached_dir = None
    _lock = threading.Lock()

    def __init__(
        self,
        workflow_dir: Optional[Path] = None,
        model_instance: Optional[Any] = None,
        backend: Optional[str] = None,
    ):
        self.workflow_dir = Path(workflow_dir) if workflow_dir else DEFAULT_WORKFLOW_DIR
        self.documents: List[str] = []
        self.filenames: List[str] = []
        self._custom_model = model_instance
        self.backend = (backend or CIVICFIX_RAG_BACKEND or "sentence_transformers").lower().strip()
        self._tfidf_vectorizer = None
        self._tfidf_matrix = None
        self._load_documents()

    def _load_documents(self):
        """Loads all markdown files from the controlled workflows directory."""
        if not self.workflow_dir.exists():
            raise FileNotFoundError(f"Workflow directory does not exist: {self.workflow_dir}")

        files = sorted(self.workflow_dir.glob("*.md"))
        if not files:
            raise FileNotFoundError(f"No workflow documents found in {self.workflow_dir}")

        self.documents = []
        self.filenames = []
        for file_path in files:
            text = file_path.read_text(encoding="utf-8")
            self.documents.append(text)
            self.filenames.append(file_path.name)

    def _get_model(self):
        """Lazy loads SentenceTransformer model."""
        if self._custom_model:
            return self._custom_model

        if WorkflowRetriever._cached_model is None:
            with WorkflowRetriever._lock:
                if WorkflowRetriever._cached_model is None:
                    from sentence_transformers import SentenceTransformer
                    WorkflowRetriever._cached_model = SentenceTransformer(MODEL_NAME)
        return WorkflowRetriever._cached_model

    def _get_document_embeddings(self, model):
        """Computes or retrieves cached document embeddings."""
        if (
            WorkflowRetriever._cached_embeddings is not None
            and WorkflowRetriever._cached_dir == str(self.workflow_dir)
            and WorkflowRetriever._cached_filenames == self.filenames
        ):
            return WorkflowRetriever._cached_embeddings

        with WorkflowRetriever._lock:
            if (
                WorkflowRetriever._cached_embeddings is not None
                and WorkflowRetriever._cached_dir == str(self.workflow_dir)
                and WorkflowRetriever._cached_filenames == self.filenames
            ):
                return WorkflowRetriever._cached_embeddings

            embeddings = model.encode(self.documents, normalize_embeddings=True)
            WorkflowRetriever._cached_embeddings = embeddings
            WorkflowRetriever._cached_filenames = self.filenames
            WorkflowRetriever._cached_dir = str(self.workflow_dir)
            return embeddings

    def retrieve(self, query: str, top_k: int = 1) -> List[RetrievedDocument]:
        """
        Encodes query, computes cosine similarity against workflow documents,
        and returns ranked top_k RetrievedDocument items.
        """
        if not query or not query.strip():
            raise ValueError("Query cannot be empty for retrieval")

        from sklearn.metrics.pairwise import cosine_similarity

        if self.backend == "tfidf" and self._custom_model is None:
            if self._tfidf_vectorizer is None or self._tfidf_matrix is None:
                from sklearn.feature_extraction.text import TfidfVectorizer
                self._tfidf_vectorizer = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
                self._tfidf_matrix = self._tfidf_vectorizer.fit_transform(self.documents)
            query_vec = self._tfidf_vectorizer.transform([query])
            similarities = cosine_similarity(query_vec, self._tfidf_matrix)[0]
        else:
            model = self._get_model()
            doc_embeddings = self._get_document_embeddings(model)
            query_embedding = model.encode([query], normalize_embeddings=True)
            similarities = cosine_similarity(query_embedding, doc_embeddings)[0]

        ranked_indices = similarities.argsort()[::-1]

        results = []
        for index in ranked_indices[:top_k]:
            results.append(
                RetrievedDocument(
                    filename=self.filenames[index],
                    score=round(float(similarities[index]), 4),
                    content=self.documents[index]
                )
            )
        return results
