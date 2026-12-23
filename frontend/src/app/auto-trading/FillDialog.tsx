'use client';

import { useState } from 'react';
import { isAxiosError } from 'axios';
import { useMutation } from '@tanstack/react-query';
import api from '@/lib/api';
import { marketMoney, marketName } from '@/lib/market';
import type { Account, Action } from '@/lib/trading';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';

export default function FillDialog({ action, account, close, saved }: {
  action: Action; account: Account; close: () => void; saved: () => Promise<void>;
}) {
  const { market, last_open, budget, fee, fx } = account;
  const undo = action.type === 'undo';
  const buy = action.type === 'buy';
  const [symbol, setSymbol] = useState(action.item?.symbol ?? '');
  const [day, setDay] = useState(last_open);
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState(String(action.type === 'sell'
    ? action.item.sell?.quantity ?? action.item.quantity : action.item?.quantity ?? ''));
  const cost = Number(price) * Number(quantity) * fx * (1 + fee);
  const request = useMutation({
    mutationFn: async () => {
      if (action.type === 'undo') {
        const row = action.item;
        return api.delete('/api/trading/' + row.position_id + '/last', {
          params: { step: row.closed ? 'close' : row.partial ? 'partial' : 'buy' },
        });
      }
      const body = { market, day, price: Number(price), quantity: Number(quantity) };
      return action.type === 'buy'
        ? api.post('/api/trading/buys', { ...body, symbol, breakout: action.item?.breakout })
        : api.post('/api/trading/' + action.item.position_id + '/sells', { ...body, expected_remaining: action.item.quantity });
    },
    onSuccess: async () => { await saved(); close(); },
  });
  const detail = isAxiosError(request.error) ? request.error.response?.data?.detail : null;
  const title = undo ? '최근 기록 취소' : buy ? action.item ? '매수 체결 기록' : '기존 보유 등록' : '매도 체결 기록';
  return <Dialog open onOpenChange={v => { if (!v && !request.isPending) close(); }}>
    <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{title} · {marketName(market)}</DialogTitle>
        <DialogDescription>개인 매매 기록에만 반영됩니다. 증권사로 주문을 보내지 않습니다.</DialogDescription>
      </DialogHeader>
      <form className="space-y-4 text-sm" onSubmit={e => { e.preventDefault(); if (!request.isPending) request.mutate(); }}>
        {undo ? <p>{symbol}의 {action.item.closed ?? action.item.partial ?? action.item.bought} {action.item.closed ? '전량 매도' : action.item.partial ? '절반 익절' : '매수'} 기록을 취소할까요?</p> : <>
          {action.item ? <p className="font-semibold">{action.item.name} · {symbol}</p> :
            <label className="block">종목 코드<Input required maxLength={20} value={symbol} placeholder={market === 'KR' ? '005930' : 'AAPL'} onChange={e => setSymbol(e.target.value.toUpperCase())} /></label>}
          <label className="block">체결일 (현지 기준)<Input type="date" required value={day} max={last_open} readOnly={buy && !!action.item}
            min={action.type === 'sell' ? action.item.partial ?? action.item.bought : undefined} onChange={e => setDay(e.target.value)} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label>체결 단가 ({market === 'KR' ? '원' : 'USD'})<Input type="number" step="any" min="0.000001" required value={price} onChange={e => setPrice(e.target.value)} placeholder="단가 입력" /></label>
            <label>체결 수량 (주)<Input type="number" min={1} step={1} required readOnly={!buy} value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
          </div>
          {buy && <div className="text-xs space-y-1 text-muted-foreground">
            <p className={cost > budget ? 'text-destructive' : ''}>수수료 포함 {marketMoney(cost, 'KR')} / 한도 {marketMoney(budget, 'KR')}</p>
            {Number(price) > 0 && <button type="button" className="underline" onClick={() => setQuantity(String(Math.floor(budget / (Number(price) * fx * (1 + fee)))))}>한도에 맞춰 수량 계산</button>}
            {!action.item && <p>이미 매수한 종목을 오래된 순서로 입력하세요. A안의 한도와 매수 간격이 적용됩니다.</p>}
          </div>}
        </>}
        {request.isError && <p className="text-destructive" role="alert">{typeof detail === 'string' ? detail : '저장할 수 없습니다. 입력값과 최신 기록을 확인해 주세요.'}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={request.isPending} onClick={close}>닫기</Button>
          <Button type="submit" disabled={request.isPending || (buy && cost > budget)}>{request.isPending ? '반영 중…' : undo ? '기록 취소' : '기록 저장'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
