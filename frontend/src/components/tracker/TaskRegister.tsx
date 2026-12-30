'use client';

import { useState, type FormEvent } from 'react';
import { BellPlus, ClipboardPlus, UserRoundPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { request, useCollection, type Row } from './data';
import { Panel, State, Status } from './UI';
import { AdminLayout } from '../../app/admin/components/AdminLayout';

export function TaskRegister({ reminders = false }: { reminders?: boolean }) {
  const { token } = useAuth();
  const [refresh, setRefresh] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [caseId, setCaseId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [message, setMessage] = useState('');
  const tasks = useCollection('/tracker/tasks/?refresh=' + refresh);
  const people = useCollection('/tracker/team/directory/');
  const cases = useCollection('/tracker/cases/');
  const rows = (tasks.data?.rows || []).filter((row: Row) =>
    !reminders || (row.due_at && !['completed', 'cancelled'].includes(String(row.status))));

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setMessage('');
    try {
      await request('/tracker/tasks/', token, {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(), description: description.trim(), case: caseId ? Number(caseId) : null,
          assigned_to: assigneeId ? Number(assigneeId) : null, due_at: dueAt ? new Date(dueAt).toISOString() : null,
        }),
      });
      setTitle(''); setDescription(''); setCaseId(''); setAssigneeId(''); setDueAt('');
      setMessage(assigneeId ? 'Task created. An in-app notification was sent to the assignee.' : 'Task created.');
      setRefresh(value => value + 1);
    } catch {
      setMessage('The task could not be created. Check the details and try again.');
    }
  }

  async function reassign(row: Row, selectedId: string) {
    if (!token) return;
    try {
      await request('/tracker/tasks/' + String(row.id) + '/', token, {
        method: 'PATCH', body: JSON.stringify({ assigned_to: selectedId ? Number(selectedId) : null }),
      });
      setMessage(selectedId ? 'Task reassigned. An in-app notification was sent to the new assignee.' : 'Task assignment cleared.');
      setRefresh(value => value + 1);
    } catch {
      setMessage('The task assignment could not be changed.');
    }
  }

  return <AdminLayout title={reminders ? 'Reminders & Next Actions' : 'Tasks'}
    subtitle={reminders ? 'Due dates and follow-up work' : 'Create tasks and assign them to the team'}
    activePath={reminders ? '/admin/reminders' : '/admin/tasks'}>
    <div className="tracker-stack">
      {!reminders && <Panel title="Create and assign a task" description="The assignee receives an in-app notification when assigned or reassigned.">
        <form className="tracker-task-create" onSubmit={event => void createTask(event)}>
          <label>Task title<input required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} placeholder="What needs to be done?"/></label>
          <label>Case (optional)<select value={caseId} onChange={event => setCaseId(event.target.value)}>
            <option value="">General task</option>{(cases.data?.rows || []).map(row => <option key={String(row.id)} value={String(row.id)}>{String(row.reference)} · {String(row.title)}</option>)}
          </select></label>
          <label>Assign to<select value={assigneeId} onChange={event => setAssigneeId(event.target.value)}>
            <option value="">Unassigned</option>{(people.data?.rows || []).map(person => <option key={String(person.id)} value={String(person.id)}>{String(person.full_name)}</option>)}
          </select></label>
          <label>Due date<input type="datetime-local" value={dueAt} onChange={event => setDueAt(event.target.value)}/></label>
          <label className="wide">Details<textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} placeholder="Add instructions or context"/></label>
          <button className="tracker-button" type="submit"><ClipboardPlus size={17}/> Create task</button>
          {message && <p role="status" className="tracker-document-message">{message}</p>}
        </form>
      </Panel>}
      {reminders && message && <p role="status" className="tracker-document-message">{message}</p>}
      <Panel title={reminders ? 'Upcoming actions' : 'Task register'}>
        <State loading={!tasks.data && !tasks.error} error={tasks.error}
          empty={tasks.data && !rows.length ? (reminders ? 'No upcoming actions.' : 'No tasks have been added yet.') : undefined}>
          {rows.map((row: Row) => <div className="tracker-row tracker-task-row" key={String(row.id)}>
            <div><strong>{String(row.title || 'Task')}</strong>
              <p>{row.case_reference ? 'Case ' + String(row.case_reference) : 'General task'}
                {row.due_at ? ' · Due ' + new Date(String(row.due_at)).toLocaleString() : ''}</p>
              {Boolean(row.description) && <p>{String(row.description)}</p>}
            </div>
            <label className="tracker-task-assignee"><UserRoundPlus size={15}/><select aria-label={'Assignee for ' + String(row.title)}
              value={String(row.assigned_to || '')} onChange={event => void reassign(row, event.target.value)}>
              <option value="">Unassigned</option>{(people.data?.rows || []).map(person => <option key={String(person.id)} value={String(person.id)}>{String(person.full_name)}</option>)}
            </select></label>
            <Status value={String(row.status || '')}/>
          </div>)}
        </State>
      </Panel>
      {reminders && <p className="tracker-team-note"><BellPlus size={15}/> Assigning or reassigning an action notifies the new assignee.</p>}
    </div>
  </AdminLayout>;
}
