import React, { useState, useEffect } from 'react';
import {
  Brain,
  X,
  CheckCircle2,
  XCircle,
  HelpCircle,
  FileText,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { DocumentItem, QuizQuestion } from '../../types';
import { api } from '../../services/api';

interface QuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: DocumentItem | null;
}

export const QuizModal: React.FC<QuizModalProps> = ({ isOpen, onClose, document }) => {
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [showExplanation, setShowExplanation] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen && document?.id) {
      loadQuiz(document.id);
    }
  }, [isOpen, document?.id]);

  const loadQuiz = async (docId: string) => {
    setIsLoading(true);
    setQuestions([]);
    setCurrentIdx(0);
    setSelectedAnswers({});
    setShowExplanation(false);
    try {
      const q = await api.quiz(docId);
      setQuestions(q);
    } catch (err) {
      console.error('Failed to generate quiz:', err);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen || !document) return null;

  const currentQ = questions[currentIdx];
  const selectedOption = selectedAnswers[currentIdx];
  const isAnswered = selectedOption !== undefined;
  const isCorrect = isAnswered && selectedOption === currentQ?.correctAnswerIndex;

  const handleSelectOption = (optIdx: number) => {
    if (isAnswered) return;
    setSelectedAnswers((prev) => ({ ...prev, [currentIdx]: optIdx }));
    setShowExplanation(true);
  };

  const handleNext = () => {
    setShowExplanation(false);
    if (currentIdx < questions.length - 1) {
      setCurrentIdx((prev) => prev + 1);
    }
  };

  const totalAnswered = Object.keys(selectedAnswers).length;
  const totalCorrect = Object.entries(selectedAnswers).filter(
    ([idx, ans]) => ans === questions[Number(idx)]?.correctAnswerIndex
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-[#0e0e0e] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-[#080808]">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-[#F27D26]" />
            <div>
              <h3 className="font-bold text-xs uppercase tracking-wider text-white">Grounded Document Quiz</h3>
              <div className="text-[10px] text-white/50 truncate max-w-md font-body">{document.name}</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading ? (
            <div className="py-20 text-center text-white/40 text-xs space-y-3">
              <div className="w-8 h-8 border-2 border-[#F27D26] border-t-transparent rounded-full animate-spin mx-auto" />
              <div className="font-bold uppercase tracking-wider text-[10px]">Formulating comprehension questions grounded in document text...</div>
            </div>
          ) : questions.length > 0 && currentQ ? (
            <div className="space-y-5">
              {/* Progress & Score Bar */}
              <div className="flex items-center justify-between text-xs text-white/50 border-b border-white/10 pb-3">
                <span className="font-bold uppercase text-[10px] tracking-wider text-white">
                  Question {currentIdx + 1} of {questions.length}
                </span>
                <span className="font-mono font-bold text-[#F27D26] text-xs">
                  Score: {totalCorrect} / {totalAnswered} ({totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0}%)
                </span>
              </div>

              {/* Question Text */}
              <div className="p-5 rounded-2xl bg-[#141414] border border-white/15 text-sm font-bold text-white uppercase tracking-wide leading-relaxed">
                {currentQ.question}
              </div>

              {/* Options */}
              <div className="space-y-2.5">
                {currentQ.options.map((opt, idx) => {
                  let btnStyle = 'bg-[#121212] border-white/10 text-white/80 hover:border-[#F27D26] hover:bg-[#181818]';
                  if (isAnswered) {
                    if (idx === currentQ.correctAnswerIndex) {
                      btnStyle = 'bg-emerald-950/50 border-emerald-500/50 text-emerald-200';
                    } else if (idx === selectedOption) {
                      btnStyle = 'bg-rose-950/50 border-rose-500/50 text-rose-200';
                    } else {
                      btnStyle = 'bg-[#121212]/40 border-white/5 text-white/30 opacity-60';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      onClick={() => handleSelectOption(idx)}
                      disabled={isAnswered}
                      className={`w-full text-left p-4 rounded-xl border text-xs font-medium flex items-center justify-between transition-all ${btnStyle}`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-5 h-5 rounded-lg bg-black border border-white/10 flex items-center justify-center text-[10px] font-mono font-bold text-white/60">
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span className="font-body">{opt}</span>
                      </div>
                      {isAnswered && idx === currentQ.correctAnswerIndex && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      {isAnswered && idx === selectedOption && idx !== currentQ.correctAnswerIndex && (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Grounded Explanation Box */}
              {isAnswered && (
                <div
                  className={`p-4 rounded-xl border text-xs space-y-2 animate-fadeIn ${
                    isCorrect
                      ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-200'
                      : 'bg-[#141414] border-white/10 text-white/80'
                  }`}
                >
                  <div className="font-bold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                    {isCorrect ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <HelpCircle className="w-4 h-4 text-[#F27D26]" />
                    )}
                    <span>{isCorrect ? 'Correct!' : 'Grounded Explanation:'}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-white/70 font-body">
                    {currentQ.explanation}
                  </p>
                  {currentQ.sourceCitation && (
                    <div className="p-2.5 rounded-lg bg-black/60 border border-white/10 text-[10px] font-mono text-white/50 italic mt-2">
                      Source Citation: "{currentQ.sourceCitation.excerpt}" ({currentQ.sourceCitation.documentName} · Page {currentQ.sourceCitation.pageNumber})
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="py-16 text-center text-white/40 text-xs font-mono">
              No questions generated.
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-white/10 bg-[#080808] flex items-center justify-between">
          <button
            onClick={() => loadQuiz(document.id)}
            disabled={isLoading}
            className="px-4 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider text-white/50 hover:text-white hover:bg-white/5 flex items-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Regenerate Quiz</span>
          </button>

          {isAnswered && currentIdx < questions.length - 1 ? (
            <button
              onClick={handleNext}
              className="px-5 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#F27D26] hover:bg-[#ff8e38] text-black transition-all shadow-md"
            >
              Next Question
            </button>
          ) : (
            <button
              onClick={onClose}
              className="px-5 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white text-black hover:bg-white/90 transition-colors shadow-sm"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
