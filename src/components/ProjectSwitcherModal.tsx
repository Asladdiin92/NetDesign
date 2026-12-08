import { Check, Copy, Database, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { ProjectOverview } from '../domain/models';
import { resolveEffectiveLocation } from '../domain/surveyEngine';

interface ProjectSwitcherModalProps {
  isOpen: boolean;
  projects: ProjectOverview[];
  activeProjectId: string | null;
  onClose: () => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (organizationName: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onLoadSample: () => void;
}

export function ProjectSwitcherModal({
  isOpen,
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onCreateProject,
  onDuplicateProject,
  onDeleteProject,
  onLoadSample,
}: ProjectSwitcherModalProps) {
  const [newName, setNewName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmDeleteId(null);
      setNewName('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCreateSubmit = (event: FormEvent) => {
    event.preventDefault();
    onCreateProject(newName.trim() || 'Untitled Network Project');
    setNewName('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-switcher-title"
        className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div>
            <h2
              id="project-switcher-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              Project Workspace
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Switch projects, create a blank survey, or load the Harar Brewery reference preset.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close project switcher"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Project List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
          {projects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-5 py-8 text-center">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No local projects yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Create a new blank project below or load the Harar Brewery S.C. sample dataset.
              </p>
            </div>
          ) : (
            projects.map(({ project, departmentCount, totalProjectedUsers }) => {
              const isSelected = project.id === activeProjectId;
              const isConfirmingDelete = confirmDeleteId === project.id;
              const location = resolveEffectiveLocation(project);

              return (
                <div
                  key={project.id}
                  className={`rounded-xl border transition-colors ${
                    isSelected
                      ? 'border-sky-500/70 bg-sky-500/5 dark:bg-sky-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3 p-3.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProject(project.id);
                        onClose();
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                          {project.organizationName || 'Untitled Project'}
                        </span>
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 shrink-0">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Active
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{location}</span>
                        <span aria-hidden="true">·</span>
                        <span>{project.projectType}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {departmentCount} {departmentCount === 1 ? 'dept' : 'depts'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{totalProjectedUsers} projected users</span>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(project.id)}
                        aria-label={`Duplicate ${project.organizationName}`}
                        title="Duplicate project"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                      >
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteId(isConfirmingDelete ? null : project.id)
                        }
                        aria-label={`Delete ${project.organizationName}`}
                        title="Delete project"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-500/10 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {isConfirmingDelete && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-red-500/20 bg-red-500/5 px-3.5 py-2.5 text-xs">
                      <span className="text-red-600 dark:text-red-400 font-medium">
                        Delete project and all {departmentCount} departments?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-md px-2.5 py-1.5 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProject(project.id);
                            setConfirmDeleteId(null);
                          }}
                          aria-label={`Confirm delete ${project.organizationName}`}
                          className="rounded-md bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-500"
                        >
                          Confirm Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Create Blank / Load Sample Footer */}
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 px-5 py-4 space-y-3">
          <form onSubmit={handleCreateSubmit} className="flex flex-col sm:flex-row gap-2">
            <label htmlFor="new-project-name" className="sr-only">
              New project organization name
            </label>
            <input
              id="new-project-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New project organization name..."
              className="min-h-[44px] flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-sky-600 dark:bg-sky-500 px-4 py-2 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Blank Project
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              onLoadSample();
              onClose();
            }}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500/50 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
          >
            <Database className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            Load Harar Brewery Sample
          </button>
        </div>
      </div>
    </div>
  );
}
