'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AddCollaboratorDialog({ projectId, onAdded }: { projectId: string; onAdded?: () => void }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  const valid = EMAIL_RE.test(email.trim());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/notes/${projectId}/collaborators`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), projectUrl: window.location.origin + window.location.pathname }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? 'Could not add the collaborator.');
      setAdded(email.trim());
      setEmail('');
      setOpen(false);
      onAdded?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          setError(null);
        }}
      >
        <DialogTrigger asChild>
          <Button variant="outline">Add Collaborator</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Add Collaborator</DialogTitle>
          <DialogDescription className="mt-1">They will get the summary when someone sends it.</DialogDescription>
          <form onSubmit={submit} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="collaborator-email">Email address</Label>
              <Input
                id="collaborator-email"
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
              />
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <div className="flex justify-end">
              <Button type="submit" disabled={!valid || busy}>
                {busy ? 'Adding…' : 'Submit'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {added && <span className="text-xs text-green-700">Added {added}</span>}
    </div>
  );
}
