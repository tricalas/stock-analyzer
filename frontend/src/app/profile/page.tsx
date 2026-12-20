'use client';

import { apiFetch, API_BASE_URL } from '@/lib/http';

import { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import { User, Key, Save, X, Shield, Globe } from 'lucide-react';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useTimezone } from '@/hooks/useTimezone';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';

interface TimezoneOption {
  value: string;
  label: string;
}

export default function ProfilePage() {
  const { user, updateTimezone } = useAuth();
  const { formatDate } = useTimezone();
  const [isChangingTimezone, setIsChangingTimezone] = useState(false);
  const [timezones, setTimezones] = useState<TimezoneOption[]>([]);
  const [selectedTimezone, setSelectedTimezone] = useState(user?.timezone || 'Asia/Seoul');
  const [isSavingTimezone, setIsSavingTimezone] = useState(false);
  // Fetch available timezones
  useEffect(() => {
    const fetchTimezones = async () => {
      try {
        const response = await apiFetch(`${API_BASE_URL}/api/timezones`);
        if (response.ok) {
          const data = await response.json();
          setTimezones(data.timezones);
        }
      } catch (error) {
        console.error('Failed to fetch timezones:', error);
      }
    };
    fetchTimezones();
  }, []);

  // Update selected timezone when user changes
  useEffect(() => {
    if (user?.timezone) {
      setSelectedTimezone(user.timezone);
    }
  }, [user?.timezone]);

  const handleChangeTimezone = async () => {
    if (selectedTimezone === user?.timezone) {
      setIsChangingTimezone(false);
      return;
    }

    setIsSavingTimezone(true);
    try {
      await updateTimezone(selectedTimezone);
      toast.success('시간대가 변경되었습니다.');
      setIsChangingTimezone(false);
    } catch (error) {
      console.error('Error changing timezone:', error);
      toast.error('시간대 변경에 실패했습니다.');
    } finally {
      setIsSavingTimezone(false);
    }
  };

  return (
    <AppLayout>
      <Toaster position="top-center" />
      <div>
        <div className="max-w-2xl space-y-6">
          {/* Header */}
          <div>
            <h1 className="space-page-title">내 프로필</h1>
            <p className="text-sm text-muted-foreground mt-1">
              계정 정보를 확인하고 관리합니다.
            </p>
          </div>

          {/* Profile Info Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <User className="w-5 h-5 text-primary" />
                내 정보
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* User Info List */}
              <div className="space-y-3">
                <div className="flex justify-between items-center py-2">
                  <span className="text-muted-foreground">닉네임</span>
                  <span className="font-semibold">{user?.nickname}</span>
                </div>
                <Separator />
                <div className="flex justify-between items-center py-2">
                  <span className="text-muted-foreground">권한</span>
                  {user?.is_admin ? (
                    <Badge variant="secondary" className="gap-1 text-amber-600 dark:text-amber-400">
                      <Shield className="w-3 h-3" />
                      관리자
                    </Badge>
                  ) : (
                    <span className="font-semibold">일반 사용자</span>
                  )}
                </div>
                <Separator />
                <div className="flex justify-between items-center py-2">
                  <span className="text-muted-foreground">가입일</span>
                  <span className="font-semibold">
                    {user?.created_at ? formatDate(user.created_at) : '-'}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Timezone Settings Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Globe className="w-5 h-5 text-primary" />
                시간대 설정
              </CardTitle>
              <CardDescription>
                앱에 표시되는 시간대를 변경합니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!isChangingTimezone ? (
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-muted-foreground">현재 시간대: </span>
                    <span className="font-semibold">
                      {timezones.find(tz => tz.value === user?.timezone)?.label || user?.timezone || 'Asia/Seoul'}
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => setIsChangingTimezone(true)}
                  >
                    변경
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>시간대 선택</Label>
                    <Select
                      value={selectedTimezone}
                      onValueChange={setSelectedTimezone}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="시간대 선택" />
                      </SelectTrigger>
                      <SelectContent>
                        {timezones.map((tz) => (
                          <SelectItem key={tz.value} value={tz.value}>
                            {tz.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      onClick={handleChangeTimezone}
                      disabled={isSavingTimezone}
                      className="flex-1"
                    >
                      <Save className="h-4 w-4 mr-2" />
                      {isSavingTimezone ? '저장 중...' : '저장'}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setIsChangingTimezone(false);
                        setSelectedTimezone(user?.timezone || 'Asia/Seoul');
                      }}
                      className="flex-1"
                    >
                      <X className="h-4 w-4 mr-2" />
                      취소
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Key className="w-5 h-5 text-primary" />
                로그인 방법
              </CardTitle>
              <CardDescription>
                {user?.google_linked ? 'Google 계정으로 로그인합니다. 기존 PIN은 사용할 수 없습니다.'
                  : '아이디와 6자리 PIN으로 로그인합니다.'}
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
