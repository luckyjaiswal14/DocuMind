import React, { useState } from 'react';
import { FolderPlus, X } from 'lucide-react';
import { api } from '../../services/api';
import { Workspace } from '../../types';

interface NewWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onWorkspaceCreated: (ws: Workspace) => void;
}

export const NewWorkspaceModal: React.FC<NewWorkspaceModalProps> = ({
  isOpen,
  onClose,
  onWorkspaceCreated,
}) => {
  const [name, setName] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const ws = await api.createWorkspace(name.trim(), description.trim());
      onWorkspaceCreated(ws);
      setName('');
      setDescription('');
      onClose();
    } catch (err) {
      console.error('Failed to create workspace:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0e0e0e] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-[#080808]">
          <div className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-[#F27D26]" />
            <h3 className="font-bold text-xs uppercase tracking-wider text-white">Create New Workspace</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-[10px] font-bold text-white/50 uppercase tracking-[0.2em] mb-2">
              Workspace Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Q4 Financial Audit, AI Whitepapers"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-[#141414] border border-white/15 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#F27D26] font-body"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-white/50 uppercase tracking-[0.2em] mb-2">
              Description (Optional)
            </label>
            <textarea
              rows={3}
              placeholder="Brief description of the research scope or project goal..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-[#141414] border border-white/15 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#F27D26] resize-none font-body"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider text-white/50 hover:text-white hover:bg-white/5 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || isSubmitting}
              className="px-5 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#F27D26] hover:bg-[#ff8e38] text-black disabled:opacity-30 transition-all shadow-md"
            >
              {isSubmitting ? 'Creating...' : 'Create Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
