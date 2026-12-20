'use client';

import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';

import { useState, useEffect } from 'react';
import { Plus, Trash2, Shield, User as UserIcon, Loader2 } from 'lucide-react';
import { userApi } from '@/lib/api';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useTimezone } from '@/hooks/useTimezone';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface User {
  id: number;
  nickname: string;
  is_admin: boolean;
  google_linked: boolean;
  google_email: string | null;
  created_at: string;
  last_login: string | null;
}

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const { formatTableDateTime } = useTimezone();
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [newUser, setNewUser] = useState({ nickname: '', pin: '' });
  const [email, setEmail] = useState('');
  const [existing, setExisting] = useState<User | null>(null);
  const google = currentUser?.google_linked;

  function showForm(user: User | null) {
    setExisting(user);
    setEmail(user?.google_email || '');
    setNewUser({ nickname: user?.nickname || '', pin: '' });
    setIsAdding(true);
  }

  useEffect(() => {
    if (currentUser?.is_admin) {
      fetchUsers();
    }
  }, [currentUser]);

  const fetchUsers = async () => {
    try {
      setIsLoading(true);
      const data = await userApi.getAllUsers();
      setUsers(data.users);
    } catch (error: any) {
      toast.error(error.message || '사용자 목록을 불러오는데 실패했습니다.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddUser = async () => {
    if (google) {
      if (!email.trim() || !newUser.nickname.trim()) {
        toast.error('닉네임과 Google 이메일을 입력해 주세요.');
        return;
      }
      if (!confirm(`${email.trim()} 계정에 ${newUser.nickname.trim()} 사용자의 접근 권한을 부여할까요?`)) return;
      try {
        await userApi.inviteGoogle(existing ? { user_id: existing.id, email: email.trim() }
          : { nickname: newUser.nickname.trim(), email: email.trim() });
        toast.success('Google 계정을 등록했습니다.');
        setIsAdding(false);
        await fetchUsers();
      } catch (error: any) {
        const message = error.response?.data?.detail;
        toast.error(typeof message === 'string' ? message : 'Google 계정을 등록하지 못했습니다.');
      }
      return;
    }
    if (!newUser.nickname.trim() || newUser.pin.length !== 6) {
      toast.error('닉네임과 6자리 PIN을 입력해주세요.');
      return;
    }

    try {
      await userApi.createUser(newUser.nickname.trim(), newUser.pin);
      toast.success('사용자가 생성되었습니다!');
      setNewUser({ nickname: '', pin: '' });
      setIsAdding(false);
      fetchUsers();
    } catch (error: any) {
      toast.error(error.response?.data?.detail || '사용자 생성에 실패했습니다.');
    }
  };

  const handleDeleteUser = async (userId: number, nickname: string) => {
    if (!confirm(`정말 "${nickname}" 사용자를 삭제하시겠습니까?`)) {
      return;
    }

    try {
      await userApi.deleteUser(userId);
      toast.success('사용자가 삭제되었습니다.');
      fetchUsers();
    } catch (error: any) {
      toast.error(error.response?.data?.detail || '사용자 삭제에 실패했습니다.');
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return '-';
    return formatTableDateTime(dateString);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="space-page-title">사용자 관리</h1>
          <p className="text-sm text-muted-foreground mt-1">
            등록된 사용자를 관리하고 새 사용자를 추가할 수 있습니다.
          </p>
        </div>
        <Button onClick={() => showForm(null)}>
          <Plus className="w-4 h-4 mr-2" />
          새 사용자
        </Button>
      </div>

      {/* Add User Form */}
      {isAdding && (
        <Card>
          <CardContent className="pt-6">
            <h3 className="text-lg font-semibold mb-4">{existing ? "Google 계정 등록" : "새 사용자 추가"}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>닉네임</Label>
                <Input
                  disabled={!!existing}
                  value={newUser.nickname}
                  onChange={(e) => setNewUser({ ...newUser, nickname: e.target.value })}
                  placeholder="사용자 닉네임"
                  maxLength={50}
                />
              </div>
              {google ? <div className="space-y-2">
                <Label htmlFor="google-email">Google 이메일</Label>
                <Input id="google-email" type="email" value={email} autoComplete="off" maxLength={254}
                  onChange={e => setEmail(e.target.value)} placeholder="Gmail 또는 Google Workspace" />
              </div> : <div className="space-y-2">
                <Label>PIN (6자리)</Label>
                <Input
                  type="password"
                  value={newUser.pin}
                  onChange={(e) => {
                    const value = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setNewUser({ ...newUser, pin: value });
                  }}
                  placeholder="••••••"
                  className="font-mono text-center"
                  maxLength={6}
                  inputMode="numeric"
                />
                <p className="text-xs text-muted-foreground text-center">
                  {newUser.pin.length}/6
                </p>
              </div>}
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleAddUser}>
                {existing ? "등록" : "추가"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setIsAdding(false);
                  setNewUser({ nickname: '', pin: '' });
                }}
              >
                취소
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Users Table */}
      <Card>
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="px-6 py-3 text-left text-xs font-medium text-muted-foreground">
                닉네임
              </TableHead>
              <TableHead className="px-6 py-3 text-left text-xs font-medium text-muted-foreground">
                권한
              </TableHead>
              <TableHead className="px-6 py-3 text-left text-xs font-medium text-muted-foreground">
                생성일
              </TableHead>
              <TableHead className="px-6 py-3 text-left text-xs font-medium text-muted-foreground">
                마지막 로그인
              </TableHead>
              <TableHead className="px-6 py-3 text-right text-xs font-medium text-muted-foreground">
                작업
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-border">
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={5} className="px-6 py-8 text-center">
                  <div className="flex items-center justify-center gap-2">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span className="text-muted-foreground">로딩 중...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : users.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="px-6 py-8 text-center text-muted-foreground">
                  등록된 사용자가 없습니다.
                </TableCell>
              </TableRow>
            ) : (
              users.map((user) => (
                <TableRow key={user.id} className="hover:bg-muted/50 transition-colors">
                  <TableCell className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <UserIcon className="w-4 h-4 text-muted-foreground" />
                      <span className="font-medium">{user.nickname}</span>
                      {user.id === currentUser?.id && (
                        <Badge variant="secondary" className="text-xs">나</Badge>
                      )}
                    </div>
                    {user.google_email && <p className="mt-1 text-xs text-muted-foreground">
                      {user.google_email} · {user.google_linked ? 'Google 연결 완료' : '첫 로그인 대기'}
                    </p>}
                  </TableCell>
                  <TableCell className="px-6 py-4">
                    {user.is_admin ? (
                      <Badge className="bg-amber-500/20 text-amber-600 dark:text-amber-400 hover:bg-amber-500/30">
                        <Shield className="w-3 h-3 mr-1" />
                        관리자
                      </Badge>
                    ) : (
                      <span className="text-sm text-muted-foreground">일반</span>
                    )}
                  </TableCell>
                  <TableCell className="px-6 py-4 text-sm text-muted-foreground">
                    {formatDate(user.created_at)}
                  </TableCell>
                  <TableCell className="px-6 py-4 text-sm text-muted-foreground">
                    {formatDate(user.last_login)}
                  </TableCell>
                  <TableCell className="px-6 py-4 text-right">
                    {google && !user.is_admin && !user.google_linked && (
                      <Button size="sm" variant="outline" onClick={() => showForm(user)}>
                        {user.google_email ? '이메일 수정' : 'Google 등록'}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteUser(user.id, user.nickname)}
                      disabled={user.id === currentUser?.id}
                      className="text-destructive hover:text-destructive"
                      title={user.id === currentUser?.id ? '자신은 삭제할 수 없습니다' : '사용자 삭제'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Info Box */}
      <Card className="bg-muted/50">
        <CardContent className="py-4">
          <p className="text-sm text-muted-foreground">
            {google ? 'Gmail 또는 Google Workspace 주소를 등록하세요. 첫 Google 로그인 후에는 PIN 로그인이 차단되고 연결한 계정을 변경할 수 없습니다.'
              : '관리자만 새로운 사용자를 생성할 수 있습니다. 사용자는 닉네임과 6자리 PIN으로 로그인할 수 있습니다.'}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
