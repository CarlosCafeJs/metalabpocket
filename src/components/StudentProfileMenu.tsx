'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { StudentSummary } from '@/hooks/useStudentState';

export function StudentProfileMenu({ student }: { student: StudentSummary | null }) {
  const pathname = usePathname();
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [hasAvatar, setHasAvatar] = useState(false);

  useEffect(() => {
    if (!student?.id || window.metaLabDesktop?.enabled) return;
    let active = true;
    void fetch('/api/student/profile', { cache: 'no-store', credentials: 'same-origin' })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (active) setHasAvatar(data?.profile?.hasAvatar === true); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [student?.id]);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  return <div className="student-profile-menu" ref={menuRef}>
    <button className="student-profile-menu-trigger" type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      <span className="student-profile-menu-avatar" aria-hidden="true">
        {hasAvatar && student?.id
          ? <img src={`/api/instalab/avatar/${student.id}?v=${student.id}`} alt="" />
          : (student?.displayName?.charAt(0).toUpperCase() || 'C')}
      </span>
      <span className="student-profile-menu-identity"><small>ALUNO</small><strong>{student?.displayName || 'Estudante'}</strong></span>
      <span className="student-profile-menu-caret" aria-hidden="true">⌄</span>
    </button>
    {open && <nav className="student-profile-dropdown" aria-label="Menu do perfil" role="menu">
      <Link href="/dashboard" role="menuitem" aria-current={pathname === '/dashboard' ? 'page' : undefined} onClick={() => setOpen(false)}>Painel</Link>
      <Link href="/meu-perfil" role="menuitem" aria-current={pathname === '/meu-perfil' ? 'page' : undefined} onClick={() => setOpen(false)}>Configurações do perfil</Link>
      <Link href="/seguranca-senha" role="menuitem" aria-current={pathname === '/seguranca-senha' ? 'page' : undefined} onClick={() => setOpen(false)}>Segurança e senha</Link>
    </nav>}
  </div>;
}
