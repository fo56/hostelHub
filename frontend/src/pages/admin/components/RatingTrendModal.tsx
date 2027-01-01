import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { Modal } from '../../../components/ui/modal'

const MEAL_LINES = [
  ['Breakfast', '#f59e0b'],
  ['Lunch', '#3b82f6'],
  ['Snack', '#8b5cf6'],
  ['Dinner', '#10b981']
]

interface RatingTrendModalProps {
  isOpen: boolean
  onClose: () => void
  trendStats: any[]
}

export default function RatingTrendModal({ isOpen, onClose, trendStats }: RatingTrendModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Overall Rating Trend" maxWidth="max-w-[95vw]">
      {trendStats.length > 0 ? (
        <div className="h-[75vh] w-full mt-4">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trendStats} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-hairline)" vertical={false} />
              <XAxis 
                dataKey="date" 
                stroke="var(--color-muted)" 
                fontSize={12} 
                tickLine={false} 
                axisLine={false} 
                tickFormatter={(tick) => {
                  const d = new Date(tick);
                  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                }}
              />
              <YAxis stroke="var(--color-muted)" fontSize={12} domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tickLine={false} axisLine={false} />
              <Tooltip 
                contentStyle={{ backgroundColor: 'var(--color-canvas)', border: '1px solid var(--color-hairline)', borderRadius: '6px', padding: '4px 8px' }}
                itemStyle={{ fontWeight: 500, fontSize: '12px' }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} iconType="circle" iconSize={8} />
              {MEAL_LINES.map(([meal, color]) => (
                <Line key={meal} type="monotone" dataKey={meal} stroke={color} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} name={meal} connectNulls={true} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="h-[200px] flex justify-center items-center">
          <p className="text-body text-muted">Students haven't submitted enough ratings yet.</p>
        </div>
      )}
    </Modal>
  )
}
