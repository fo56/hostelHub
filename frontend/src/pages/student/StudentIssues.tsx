import { useEffect, useState } from 'react';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../hooks/useAuth';
import toast from 'react-hot-toast';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Modal } from '../../components/ui/modal';
import { Plus, MessageSquare, CheckCircle2, Clock } from 'lucide-react';
import { formatDate, priorityVariant } from '../../lib/utils';
import { logError } from '../../lib/logger';
import { RaiseIssueForm } from './components/RaiseIssueForm';

interface Issue {
  _id: string;
  category: string;
  priority: string;
  status: string;
  description: string;
  resolverNote?: string;
  createdAt: string;
  updatedAt: string;
}

export default function StudentIssuesPage() {
  const { request } = useApi();
  const [issues, setIssues] = useState<Issue[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const { user } = useAuth();

  const handleOpenModal = () => {
    if (!user?.name || !user.name.trim()) {
      toast.error('Please update your profile with your full name before raising an issue.');
      return;
    }
    setIsModalOpen(true);
  };

  useEffect(() => {
    fetchIssues();
  }, [refreshKey]);

  const fetchIssues = async () => {
    try {
      setLoading(true);
      const response = await request('/issues/my-issues', 'GET');
      setIssues(response.issues || []);
    } catch (error) {
      logError('APP', 'Failed to load your issues', error);
    } finally {
      setLoading(false);
    }
  };

  const handleIssueRaised = () => {
    setIsModalOpen(false);
    setRefreshKey(prev => prev + 1);
  };

  const getStatusVariant = (status: string) => {
    switch (status) {
      case 'OPEN':
        return 'warning';
      case 'CLOSED':
        return 'success';
      default:
        return 'outline';
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto pb-32">
      {/* Header section */}
      <section className="mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-headline text-ink">My Issues</h1>
          <p className="text-body text-muted mt-1">Track the issues you've raised and read admin responses</p>
        </div>
        <Button
          variant="secondary"
          onClick={handleOpenModal}
          className="gap-2"
        >
          <Plus className="w-4 h-4" />
          Raise New Issue
        </Button>
      </section>

      {/* Issues List */}
      <div className="space-y-4">
        {loading ? (
          <div className="py-12 text-center text-muted">Loading your issues...</div>
        ) : issues.length === 0 ? (
          <div className="py-16 px-4 text-center bg-canvas border border-hairline rounded flex flex-col items-center justify-center">
            <div className="w-16 h-16 rounded-full bg-surface-soft flex items-center justify-center mb-4 text-muted">
              <MessageSquare className="w-8 h-8" />
            </div>
            <h3 className="text-card-title text-ink mb-2">No Issues Found</h3>
            <p className="text-body text-muted max-w-md mx-auto mb-6">You haven't reported any issues yet. If you face any problems with the mess or hostel facilities, let us know.</p>
            <Button variant="secondary" onClick={handleOpenModal}>
              Raise an Issue
            </Button>
          </div>
        ) : (
          issues.map((issue) => {
            const isClosed = issue.status === 'CLOSED';
            
            return (
              <div key={issue._id} className="bg-canvas border border-hairline rounded overflow-hidden flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b border-hairline">
                  <div className="flex items-center gap-3">
                    <h3 className={`text-body capitalize ${isClosed ? 'text-muted line-through decoration-ink/30' : 'text-ink'}`}>
                      {issue.category}
                    </h3>
                    <div className="flex gap-2">
                      <Badge variant={getStatusVariant(issue.status) as any}>
                        {issue.status}
                      </Badge>
                      <Badge variant={priorityVariant(issue.priority)}>
                        {issue.priority}
                      </Badge>
                    </div>
                  </div>
                  <div className="text-body-xs font-mono text-muted flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    {formatDate(issue.createdAt)}
                  </div>
                </div>

                <div className="p-4 flex-grow">
                  <p className={`text-body whitespace-pre-wrap ${isClosed ? 'text-muted' : 'text-ink'}`}>
                    {issue.description}
                  </p>

                  {/* Admin Note Box */}
                  {issue.resolverNote && (
                    <div className="mt-4 bg-surface-soft border border-hairline rounded p-3 flex gap-3">
                      <CheckCircle2 className="w-5 h-5 text-(--color-semantic-success) shrink-0" />
                      <div>
                        <h4 className="text-caption text-muted mb-1">Admin Response</h4>
                        <p className="text-body-sm text-ink">{issue.resolverNote}</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Raise New Issue">
        <RaiseIssueForm onSuccess={handleIssueRaised} onCancel={() => setIsModalOpen(false)} />
      </Modal>
    </div>
  );
}
