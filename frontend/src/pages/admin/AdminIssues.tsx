import { useEffect, useState } from 'react';
import { useApi } from '../../hooks/useApi';
import { compareValues, useSort } from '../../hooks/useSort';
import { API_BASE_URL } from '../../lib/constants';
import { logError } from '../../lib/logger';
import { authService } from '../../services/auth.service';
import { Card } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '../../components/ui/table';
import { Badge } from '../../components/ui/badge';
import { Select } from '../../components/ui/select';
import { Pagination } from '../../components/ui/pagination';
import { SortableHead } from '../../components/ui/sortable-head';
import { TabBar } from '../../components/ui/tab-bar';
import { Modal } from '../../components/ui/modal';
import { Textarea } from '../../components/ui/textarea';
import toast from 'react-hot-toast';
import { CheckCircle, XCircle } from 'lucide-react';
import { formatDate } from '../../lib/utils';

interface Issue {
  _id: string;
  category: string;
  priority: string;
  status: string;
  description: string;
  resolverNote?: string;
  raisedBy: any; // Populated user object or string ID if not populated
  raisedByName: string;
  roomNo: string;
  createdAt: string;
  updatedAt: string;
}

const ITEMS_PER_PAGE = 15;
const PRIORITY_ORDER: Record<string, number> = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
const STATUS_ORDER: Record<string, number> = { OPEN: 1, CLOSED: 2 };

const sortValue = (issue: Issue, key: string) => {
  if (key === 'priority') return PRIORITY_ORDER[issue.priority] || 0;
  if (key === 'status') return STATUS_ORDER[issue.status] || 0;
  if (key === 'createdAt') return new Date(issue.createdAt).getTime();
  return issue[key as keyof Issue];
};

/** The student's current name, or the one saved with the issue unless that is only a login ID. */
const reporterName = (issue: Issue) => {
  if (issue.raisedBy?.name) return issue.raisedBy.name;
  if (issue.raisedByName && !issue.raisedByName.includes('@')) return issue.raisedByName;
  return 'No Name Set';
};

export default function AdminIssues() {
  const { request } = useApi();
  const [issues, setIssues] = useState<Issue[]>([]);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<any>(null);
  const [closePrompt, setClosePrompt] = useState<{ issueId: string, note: string } | null>(null);

  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterPriority, setFilterPriority] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ACTIVE');

  const [currentPage, setCurrentPage] = useState(1);
  const { sortConfig, handleSort } = useSort();

  useEffect(() => {
    fetchIssues();
    request('/admin/settings/options', 'GET').then(res => setSettings(res)).catch(err => logError('APP', 'Failed to fetch settings', err));
  }, []);

  const fetchIssues = async () => {
    try {
      const response = await request('/issues/admin/all', 'GET');
      setIssues(response.issues || []);
    } catch (error: any) {
      logError('APP', 'Failed to load issues', error);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusUpdate = async (issueId: string, newStatus: string, resolverNote?: string) => {
    try {
      const payload: any = { status: newStatus };
      if (resolverNote !== undefined) payload.resolverNote = resolverNote;

      await request(`/issues/${issueId}/status`, 'PATCH', payload);
      toast.success('Issue status updated successfully');
      fetchIssues();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update status');
    }
  };

  const categories = Array.from(new Set(issues.map(i => i.category)));

  const filteredIssues = issues.filter(issue => {
    const matchCategory = filterCategory === 'ALL' || issue.category === filterCategory;
    const matchPriority = filterPriority === 'ALL' || issue.priority === filterPriority;
    const matchStatus = filterStatus === 'ALL' ||
      (filterStatus === 'ACTIVE' && issue.status === 'OPEN') ||
      (filterStatus === 'CLOSED' && issue.status === 'CLOSED');
    return matchCategory && matchPriority && matchStatus;
  });

  if (sortConfig) {
    const { key, direction } = sortConfig;
    filteredIssues.sort((a, b) => compareValues(sortValue(a, key), sortValue(b, key), direction));
  }
  const totalPages = Math.ceil(filteredIssues.length / ITEMS_PER_PAGE);
  // Closing the only issue on the last page leaves that page empty.
  const page = Math.max(1, Math.min(currentPage, totalPages));
  const paginatedIssues = filteredIssues.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const handleDownloadPdf = () => {
    let url = `${API_BASE_URL}/issues/admin/export.pdf?status=${encodeURIComponent(filterStatus)}`;
    if (filterCategory !== 'ALL') {
      url += `&category=${encodeURIComponent(filterCategory)}`;
    }
    if (filterPriority !== 'ALL') {
      url += `&priority=${encodeURIComponent(filterPriority)}`;
    }
    
    // A plain link can't send the Authorization header, so fetch the file and download it as a blob.
    fetch(url, {
      headers: {
        'Authorization': `Bearer ${authService.getAccessToken()}`
      }
    })
    .then(res => {
      if (!res.ok) throw new Error('Failed to download PDF');
      return res.blob();
    })
    .then(blob => {
      const windowUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = windowUrl;
      a.download = `Issues_Export_${new Date().toISOString().split('T')[0]}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(windowUrl);
    })
    .catch(err => {
      logError('APP', 'Failed to download PDF', err);
    });
  };

  const categoryTabs = [{ value: 'ALL', label: 'All' }, ...categories.map(c => ({ value: c, label: c }))];
  const sortProps = { sortConfig, onSort: handleSort };

  return (
    <div className="space-y-6">
      <div className="flex flex-col-reverse sm:flex-row justify-between items-start sm:items-end border-b border-hairline mb-6 gap-3 sm:gap-0">
        <TabBar
          tabs={categoryTabs}
          active={filterCategory}
          onChange={(category) => { setFilterCategory(category); setCurrentPage(1); }}
          tabClassName="capitalize"
        />

        <div className="flex flex-wrap items-center gap-3 pb-2 w-full md:w-auto">
          <Select
            value={filterStatus}
            onChange={e => { setFilterStatus(e.target.value); setCurrentPage(1); }}
            className="w-[140px]"
          >
            <option value="ACTIVE">Active</option>
            <option value="CLOSED">Closed</option>
            <option value="ALL">All Statuses</option>
          </Select>
          <Select
            value={filterPriority}
            onChange={e => { setFilterPriority(e.target.value); setCurrentPage(1); }}
            className="w-[140px]"
          >
            <option value="ALL">All Priorities</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </Select>
          <Button onClick={handleDownloadPdf} variant="secondary" className="h-9 px-4 text-caption whitespace-nowrap">
            Download PDF
          </Button>
        </div>
      </div>

      {loading && (
        <div className="p-8 text-center text-body text-muted">Loading issues...</div>
      )}

      {!loading && filteredIssues.length === 0 && (
        <div className="p-8 text-center text-body text-muted">No issues found matching your filters.</div>
      )}

      {!loading && filteredIssues.length > 0 && (
        <Card className="overflow-hidden shadow-none border-hairline flex flex-col">
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            totalItems={filteredIssues.length}
            itemsPerPage={ITEMS_PER_PAGE}
          />
          <Table>
            <TableHeader>
              <TableRow className="bg-surface-soft">
                <SortableHead label="Category" sortKey="category" {...sortProps} />
                <SortableHead label="Issue" sortKey="description" align="left" className="w-[300px] hover:bg-surface" {...sortProps} />
                <SortableHead label="Raised By" sortKey="raisedByName" {...sortProps} />
                <SortableHead label="Room No" sortKey="roomNo" {...sortProps} />
                <SortableHead label="Date" sortKey="createdAt" {...sortProps} />
                <SortableHead label="Status" sortKey="status" {...sortProps} />
                <SortableHead label="Priority" sortKey="priority" {...sortProps} />
                <SortableHead label="Note" sortKey="resolverNote" {...sortProps} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedIssues.map((issue) => (
                <TableRow key={issue._id} className="transition-colors hover:bg-surface-soft">
                  <TableCell className="text-center capitalize text-ink">
                    {issue.category}
                  </TableCell>
                  <TableCell className="max-w-[300px] leading-tight">
                    <p className={`${issue.status === 'CLOSED' ? 'line-through text-(--color-ink)/50' : 'text-(--color-ink)/80'}`}>
                      {issue.description}
                    </p>
                  </TableCell>
                  <TableCell className="text-center text-muted">
                    {reporterName(issue)}
                  </TableCell>
                  <TableCell className="text-center text-muted font-mono text-body-sm">
                    {issue.roomNo}
                  </TableCell>
                  <TableCell className="text-center text-muted whitespace-nowrap font-mono">
                    {formatDate(issue.createdAt)}
                  </TableCell>
                  <TableCell className="text-center">
                    <button
                      onClick={() => {
                        if (issue.status === 'CLOSED') {
                          handleStatusUpdate(issue._id, 'OPEN');
                        } else {
                          setClosePrompt({
                            issueId: issue._id,
                            note: settings?.defaultResolverNote || "Fixed the issue as requested."
                          });
                        }
                      }}
                      className={`p-1.5 rounded transition-colors ${
                        issue.status === 'CLOSED'
                          ? 'text-(--color-semantic-success) hover:bg-(--color-semantic-success)/10'
                          : 'text-muted hover:text-(--color-ink) hover:bg-surface'
                      }`}
                      title={issue.status === 'CLOSED' ? 'Reopen Issue' : 'Close Issue'}
                    >
                      {issue.status === 'CLOSED' ? (
                        <CheckCircle className="w-5 h-5" />
                      ) : (
                        <XCircle className="w-5 h-5" />
                      )}
                    </button>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant={issue.priority === 'URGENT' || issue.priority === 'HIGH' ? 'error' : 'warning'} className="px-2 py-1 rounded uppercase tracking-wider">
                      {issue.priority}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center text-muted max-w-[200px] truncate" title={issue.resolverNote || ''}>
                    {issue.resolverNote ? issue.resolverNote : '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Modal isOpen={!!closePrompt} onClose={() => setClosePrompt(null)} title="Resolve Issue">
        <div className="p-6">
          <p className="text-body text-ink mb-4">Please provide a closing remark for the student.</p>
          <Textarea
            value={closePrompt?.note || ''}
            onChange={(e) => closePrompt && setClosePrompt({ ...closePrompt, note: e.target.value })}
            className="w-full"
            rows={3}
          />
          <div className="flex justify-end gap-3 mt-6">
            <Button variant="secondary" onClick={() => setClosePrompt(null)}>Cancel</Button>
            <Button variant="primary" onClick={() => {
              if (closePrompt) {
                handleStatusUpdate(closePrompt.issueId, 'CLOSED', closePrompt.note);
                setClosePrompt(null);
              }
            }}>Resolve Issue</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
