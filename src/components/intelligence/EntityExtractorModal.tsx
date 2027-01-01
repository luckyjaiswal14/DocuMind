import { StudySource } from './StudySource';
import React, { useState, useEffect } from 'react';
import {
  Building,
  X,
  Search,
} from 'lucide-react';
import { DocumentItem, EntityExtractionResult } from '../../types';
import { api } from '../../services/api';

interface EntityExtractorModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: DocumentItem | null;
}

export const EntityExtractorModal: React.FC<EntityExtractorModalProps> = ({
  isOpen,
  onClose,
  document,
}) => {
  const [data, setData] = useState<EntityExtractionResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    if (isOpen && document?.id) {
      fetchEntities(document.id);
    }
  }, [isOpen, document?.id]);

  const fetchEntities = async (docId: string) => {
    setIsLoading(true);
    try {
      const res = await api.extract(docId);
      setData(res);
    } catch (err) {
      console.error('Failed to extract entities:', err);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen || !document) return null;

  const entities = data?.entities || [];
  const categories = ['all', 'Organization', 'Person', 'Financial', 'Date', 'Metric', 'Requirement', 'Term'];

  const filteredEntities = entities.filter((ent) => {
    const matchesCat =
      !selectedCategory || selectedCategory.toLowerCase() === 'all' ||
      (ent.category && ent.category.toLowerCase() === selectedCategory.toLowerCase());
    const query = (searchQuery || '').toLowerCase();
    const matchesSearch =
      !query ||
      (ent.name && ent.name.toLowerCase().includes(query)) ||
      (ent.context && ent.context.toLowerCase().includes(query));
    return Boolean(matchesCat && matchesSearch);
  });

  const getCategoryBadge = (cat?: string) => {
    const lower = (cat || '').toLowerCase();
    switch (lower) {
      case 'organization':
        return <span className="px-2 py-0.5 rounded text-[10px] bg-cyan-950/60 text-cyan-300 border border-cyan-500/30">Organization</span>;
      case 'financial':
        return <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-950/60 text-emerald-300 border border-emerald-500/30">Financial</span>;
      case 'date':
        return <span className="px-2 py-0.5 rounded text-[10px] bg-amber-950/60 text-amber-300 border border-amber-500/30">Date</span>;
      case 'person':
        return <span className="px-2 py-0.5 rounded text-[10px] bg-purple-950/60 text-purple-300 border border-purple-500/30">Person</span>;
      case 'metric':
        return <span className="px-2 py-0.5 rounded text-[10px] bg-indigo-950/60 text-indigo-300 border border-indigo-500/30">Metric</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300">{cat || "Entity"}</span>;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-3xl max-h-[85vh] rounded-2xl bg-surface border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-surface">
          <div className="flex items-center gap-2">
            <Building className="w-4 h-4 text-accent" />
            <div>
              <h3 className="font-bold text-xs uppercase tracking-wider text-white">Structured Entity Extraction</h3>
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

        {/* Filter Toolbar */}
        <div className="p-3.5 border-b border-white/10 bg-surface flex flex-wrap items-center justify-between gap-3">
          {/* Categories */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors ${
                  selectedCategory.toLowerCase() === cat.toLowerCase()
                    ? 'bg-white text-black shadow-sm'
                    : 'bg-raised-2 text-white/50 hover:text-white border border-white/10'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search names and context..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 rounded-xl bg-raised-2 border border-white/15 text-xs text-white placeholder-white/30 focus:outline-none focus:border-accent w-52 font-body"
            />
          </div>
        </div>

        {/* Modal Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {isLoading ? (
            <div className="py-16 text-center text-white/40 text-xs space-y-3">
              <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto" />
              <div className="font-bold uppercase tracking-wider text-[10px]">Extracting entities, organizations, and financial figures...</div>
            </div>
          ) : filteredEntities.length > 0 ? (
            <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-surface overflow-hidden">
              {filteredEntities.map((ent, idx) => (
                <div key={idx} className="p-4 hover:bg-white/5 text-xs space-y-1.5 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white uppercase tracking-wide text-xs">{ent.name}</span>
                      {getCategoryBadge(ent.category)}
                    </div>
                    <span className="text-[9px] font-mono font-bold text-white/40 uppercase tracking-wider bg-black px-2 py-0.5 rounded border border-white/10">
                      Page {ent.pageNumber}
                    </span>
                  </div>
                  <p className="text-[11px] text-white/60 leading-relaxed italic font-body">
                    {ent.context}
                  </p>
                  <StudySource document={document} source={ent} />
                </div>
              ))}
            </div>
          ) : (
            <div className="py-16 text-center text-white/40 text-xs font-mono">
              No matching entities found.
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-white/10 bg-surface flex items-center justify-between text-xs text-white/50">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider">Total Entities: {filteredEntities.length}</span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white text-black hover:bg-white/90 transition-colors shadow-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
