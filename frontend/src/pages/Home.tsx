import type { ReactNode } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

const studentSteps = [
  "See today's meals and the week's menu",
  'Vote for the dishes you want',
  'Rate meals and report issues',
]

const adminSteps = [
  'Register your hostel',
  'Add your students and dishes',
  'Generate and publish the weekly menu',
]

function PathCard({ title, steps, children }: { title: string; steps: string[]; children: ReactNode }) {
  return (
    <section className="border border-hairline rounded p-5 sm:p-6 flex flex-col gap-5">
      <h2 className="text-card-title text-ink">{title}</h2>
      <ol className="space-y-3 flex-1">
        {steps.map((step, index) => (
          <li key={step} className="flex gap-3 text-body-sm text-ink">
            <span className="font-mono text-muted w-4 shrink-0">{index + 1}</span>
            {step}
          </li>
        ))}
      </ol>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

export default function Home() {
  const navigate = useNavigate()

  return (
    <div className="flex-1 w-full max-w-4xl mx-auto py-8 sm:py-16">
      <h1 className="text-headline sm:text-[34px]! text-ink mb-3">Have a say in what your hostel mess serves</h1>
      <p className="text-body text-muted max-w-2xl mb-8 sm:mb-10">
        Students vote on dishes, the hostel publishes a weekly menu from those votes, and everyone can rate what was served.
      </p>

      <div className="grid md:grid-cols-2 gap-4">
        <PathCard title="I live in a hostel" steps={studentSteps}>
          <Button className="w-full" onClick={() => navigate('/login')}>Log in</Button>
          <p className="text-body-xs text-muted">Your hostel admin gives you your username and password.</p>
        </PathCard>

        <PathCard title="I run a hostel" steps={adminSteps}>
          <Button variant="secondary" className="w-full" onClick={() => navigate('/admin/register')}>Register a hostel</Button>
          <p className="text-body-xs text-muted">
            Already registered? <Link to="/login" className="underline text-ink">Log in</Link>
          </p>
        </PathCard>
      </div>
    </div>
  )
}
