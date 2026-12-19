import React, {useRef, useState} from 'react';
import {Download} from 'lucide-react';
import {backupLimit, exportPlaybook, previewPlaybook} from './playbookBackup';
import './playbookBackup.css';

const count=(n:number,name:string)=>n+' '+name+(n===1?'':'s');
export function PlaybookBackup({onRestored}:{onRestored:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const [preview, show] = useState<ReturnType<typeof previewPlaybook>>();
  const [message, say] = useState('');
  const [error, warn] = useState('');
  function clear() {
    request.current++;
    show(undefined); say(''); warn('');
    if (file.current) file.current.value = '';
  }
  function download() {
    clear();
    try {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([exportPlaybook()], {type:'application/json'}));
      link.download = 'Coach-Core-Playbook.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      say('Check your downloads for Coach-Core-Playbook.json.');
    } catch {
      warn('Could not create a complete backup. Check saved plays, formations, concepts, lesson drafts, rulebooks and browser storage.');
    }
  }
  async function select(source:File) {
    clear();
    const token = request.current;
    if (source.size > backupLimit) return warn('Choose a playbook backup under 4 MB.');
    try {
      const text = await source.text();
      if (token === request.current) show(previewPlaybook(text));
    } catch (e) {
      if (token === request.current) warn(e instanceof Error ? e.message : 'Could not open this file.');
    }
  }
  function restore() {
    if (!preview?.changed) return;
    try {
      preview.restore();
      onRestored();
      clear();
      say('Playbook restored. Open Playbook for your plays and Practice to review any lesson drafts.' +
        (preview.formations || preview.concepts ? ' In a passing play, choose Reuse to find your saved formations and concepts.' : ''));
    } catch (e) {
      clear();
      warn(e instanceof Error ? e.message : 'Could not restore this playbook.');
    }
  }
  return <>
    <button className="hub-link" onClick={()=>{clear();dialog.current?.showModal();}}><Download/>Back up or restore</button>
    <dialog className="hub-reset playbook-backup" ref={dialog} aria-label="Back up or restore" onClose={clear}>
      <h2>Keep your playbook</h2>
      <p>Save play revisions, reusable formations and route concepts, lesson drafts, Staff Rulebooks, competition and lesson language in one file.</p>
      <p>Use fictional data only. Practice schedules, station reports, approvals, replies, family details and media stay out of the file.</p>
      <button className="hub-primary" onClick={download}>Download playbook</button>
      <label>Restore from a backup
        <input ref={file} type="file" accept=".json,application/json" onChange={e=>{
          const source=e.target.files?.[0];
          if (source) void select(source);
        }}/>
      </label>
      {preview&&<section aria-label="Backup contents">
        <p role="status">{count(preview.plays,'play')} · {count(preview.revisions,'revision')} · {count(preview.lessons,'lesson draft')} · {count(preview.books,'rulebook')}</p>
        <p>{count(preview.formations,'formation')} · {count(preview.concepts,'route concept')}</p>
        <p>Competition {preview.profile??'unset'} · Language {preview.language??'unset'}</p>
        {preview.changed?<><p>Existing work stays in place. Review and approve lessons again before teaching.</p>
          <button className="hub-primary" onClick={restore}>Restore playbook</button></>:<p>No new work to restore.</p>}
      </section>}
      {error&&<p role="alert">{error}</p>}
      {message&&<p role="status">{message}</p>}
      <button onClick={()=>dialog.current?.close()}>{preview?.changed?'Cancel':'Close'}</button>
    </dialog>
  </>;
}
