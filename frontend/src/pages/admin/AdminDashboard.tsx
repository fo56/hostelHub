import { useEffect, useState } from 'react';
import { useApi } from '../../hooks/useApi';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { formatDate } from '../../lib/utils';

export default function AdminDashboard() {
  const { request } = useApi();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      const data = await request('/admin/dashboard', 'GET', undefined, { skipCache: true });
      setStats(data);
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to fetch dashboard data');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-muted">Loading Dashboard Data...</div>;
  }

  if (!stats) {
    return <div className="p-8 text-center text-semantic-error">Failed to load dashboard.</div>;
  }

  const summaryCards = [
    { label: 'Registered Students', value: stats.totalStudents, color: '' },
    { label: 'Active Dishes', value: stats.activeDishes, color: '' },
    { label: 'Open Issues', value: stats.openIssues, color: 'text-semantic-error' },
    { label: 'Total Votes', value: stats.totalVotes, color: 'text-ink' }
  ];

  return (
    <div className="space-y-6 pb-6">
      <div className="flex justify-end">
        <Button variant="secondary" 
          onClick={fetchDashboardData}
        >
          Refresh Data
        </Button>
      </div>

      {/* Summary Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryCards.map(({ label, value, color }) => (
          <div key={label} className="bg-canvas border border-hairline rounded p-4 flex flex-col justify-between">
            <h3 className="text-muted text-body-sm">{label}</h3>
            <p className={`text-headline font-mono mt-2 ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      {/* Activity Log Section */}
      <div className="bg-canvas border border-hairline rounded overflow-hidden">
        <div className="p-4 border-b border-hairline flex justify-between items-center">
          <h2 className="text-card-title">Recent Hostel Activity</h2>
          <span className="text-caption text-muted px-2 py-1 rounded border border-hairline">
            Live Feed
          </span>
        </div>
        <div className="p-0">
          {stats.recentActivity && stats.recentActivity.length > 0 ? (
            <div className="max-h-72 overflow-y-auto">
              <Table>
                <TableHeader className="sticky top-0 z-10">
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.recentActivity.map((log: any) => (
                    <TableRow key={log._id}>
                      <TableCell className="text-ink">
                        {log.userId?.username || 'Unknown User'}
                      </TableCell>
                      <TableCell className="text-muted">
                        {log.userId?.role || 'UNKNOWN'}
                      </TableCell>
                      <TableCell className="text-muted">
                        {log.action}
                      </TableCell>
                      <TableCell className="text-muted font-mono whitespace-nowrap">
                        {formatDate(log.createdAt, true)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
             <div className="p-4 text-center text-muted">
               No recent activity found.
             </div>
          )}
        </div>
      </div>
    </div>
  );
}
