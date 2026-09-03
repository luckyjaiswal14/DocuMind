import React, { useState } from 'react';
import {
  Folder,
  X,
  Trash2,
  Plus,
  Check,
  AlertTriangle,
  FileText,
  Clock,
  ChevronRight,
} from 'lucide-react';
import { Workspace } from '../../types';

interface ManageWorkspacesModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaces: Workspace[];
  currentWorkspace: Workspace | null;
  onSelectWorkspace: (ws: Workspace) => void;
  onDeleteWorkspace: (workspaceId: string) => Promise<void>;
  onOpenNewWorkspaceModal: () => void;
}

export const ManageWorkspacesModal: React.FC<ManageWorkspacesModalProps> = ({
  isOpen,
  onClose,
  workspaces,
  currentWorkspace,
  onSelectWorkspace,
  onDeleteWorkspace,
  onOpenNewWorkspaceModal,
}) => {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleDeleteConfirm = async (wsId: string) => {
    setDeletingId(wsId);
    try {
      await onDeleteWorkspace(wsId);
      setConfirmDeleteId(null);
    } catch (err) {
      console.error('Error deleting workspace:', err);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#0e0e0e] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-[#080808]">
          <div className="flex items-center gap-2">
            <Folder className="w-4 h-4 text-[#F27D26]" />
            <h3 className="font-bold text-xs uppercase tracking-wider text-white">Manage Workspaces</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Workspace List */}
        <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-bold text-white/50 uppercase tracking-[0.2em]">
              Available Workspaces ({workspaces.length})
            </span>
            <button
              onClick={() => {
                onClose();
                onOpenNewWorkspaceModal();
              }}
              className="text-[10px] font-bold uppercase tracking-wider text-[#F27D26] hover:underline flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>Create New</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {workspaces.map((ws) => {
              const isCurrent = currentWorkspace?.id === ws.id;
              const isConfirming = confirmDeleteId === ws.id;
              const isDeleting = deletingId === ws.id;

              return (
                <div
                  key={ws.id}
                  className={`p-3.5 rounded-xl border transition-all ${
                    isCurrent
                      ? 'bg-[#161616] border-[#F27D26]/50 shadow-md'
                      : 'bg-[#121212] border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-white truncate uppercase tracking-wide">
                          {ws.name}
                        </span>
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-full text-[8px] font-bold uppercase tracking-wider bg-[#F27D26]/20 text-[#F27D26] border border-[#F27D26]/40 flex items-center gap-1">
                            <Check className="w-2 h-2" />
                            Active
                          </span>
                        )}
                      </div>

                      {ws.description && (
                        <p className="text-[11px] text-white/50 mt-1 line-clamp-1 font-body">
                          {ws.description}
                        </p>
                      )}

                      <div className="flex items-center gap-3 text-[10px] text-white/40 mt-2 font-mono">
                        <span className="flex items-center gap-1">
                          <FileText className="w-3 h-3 text-[#F27D26]" />
                          {ws.document_count || 0} document{ws.document_count === 1 ? '' : 's'}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-white/30" />
                          {new Date(ws.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isCurrent && (
                        <button
                          onClick={() => {
                            onSelectWorkspace(ws);
                            onClose();
                          }}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-white/5 hover:bg-white/10 text-white/80 transition-colors flex items-center gap-1"
                          title="Switch to this workspace"
                        >
                          <span>Switch</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      )}

                      <button
                        onClick={() => {
                          setConfirmDeleteId(isConfirming ? null : ws.id);
                        }}
                        className={`p-1.5 rounded-lg transition-colors ${
                          isConfirming
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'text-white/30 hover:text-rose-400 hover:bg-white/5'
                        }`}
                        title="Delete workspace"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Delete Confirmation */}
                  {isConfirming && (
                    <div className="mt-3 pt-3 border-t border-white/10 bg-rose-950/20 rounded-lg p-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-rose-300 text-[11px]">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                        <span>Delete workspace and all documents inside?</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded text-[9px] font-bold uppercase tracking-wider text-white/60 hover:text-white"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => handleDeleteConfirm(ws.id)}
                          disabled={isDeleting}
                          className="px-3 py-1 rounded text-[9px] font-bold uppercase tracking-wider bg-rose-600 hover:bg-rose-500 text-white shadow"
                        >
                          {isDeleting ? 'Deleting...' : 'Confirm'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-white/10 bg-[#080808] flex items-center justify-between">
          <button
            onClick={() => {
              onClose();
              onOpenNewWorkspaceModal();
            }}
            className="px-4 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#F27D26] hover:bg-[#ff8e38] text-black transition-all flex items-center gap-1.5 shadow"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Workspace</span>
          </button>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white text-black hover:bg-white/90 transition-colors shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
