import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useApi } from '../../../hooks/useApi';
import { logError } from '../../../lib/logger';
import { Button } from '../../../components/ui/button';
import { Select } from '../../../components/ui/select';
import { Textarea } from '../../../components/ui/textarea';

interface RaiseIssueFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export function RaiseIssueForm({ onSuccess, onCancel }: RaiseIssueFormProps) {
  const { request } = useApi();
  const [formData, setFormData] = useState({
    category: '',
    priority: 'MEDIUM',
    description: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [categories, setCategories] = useState<string[]>([]);
  const priorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

  useEffect(() => {
    request('/issues/categories').then((res: any) => {
      if (res.categories) setCategories(res.categories);
    }).catch(err => logError('APP', 'Failed to load issue categories', err));
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!formData.category || !formData.description) {
      setError('Please fill in all required fields');
      return;
    }
    try {
      setLoading(true);
      setError('');
      await request('/issues', 'POST', formData);
      setFormData({ category: '', priority: 'MEDIUM', description: '' });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to raise issue');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 p-4">
      {error && (
        <div className="bg-(--color-canvas) border border-(--color-semantic-error) text-(--color-semantic-error) px-4 py-3 rounded text-body-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}
      <div>
        <label htmlFor="category" className="block text-body-sm text-muted mb-1">Issue Category *</label>
        <Select id="category" name="category" value={formData.category} onChange={handleChange} className="w-full">
          <option value="">Select a category</option>
          {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
        </Select>
      </div>
      <div>
        <label htmlFor="priority" className="block text-body-sm text-muted mb-1">Priority Level</label>
        <Select id="priority" name="priority" value={formData.priority} onChange={handleChange} className="w-full">
          {priorities.map(p => <option key={p} value={p}>{p}</option>)}
        </Select>
      </div>
      <div>
        <label htmlFor="description" className="block text-body-sm text-muted mb-1">Description *</label>
        <Textarea id="description" name="description" value={formData.description} onChange={handleChange} placeholder="Describe your issue in detail..." rows={5} required />
      </div>
      <div className="flex justify-end gap-3 pt-2">
        <Button variant="secondary" type="button" onClick={onCancel} disabled={loading}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={loading}>
          {loading ? 'Raising...' : 'Raise Issue'}
        </Button>
      </div>
    </form>
  );
}
