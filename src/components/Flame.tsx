/** Chama da sequência de dias de live. */
export default function Flame({ size = 24 }: { size?: number }) {
  return (
    <svg className="flame" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#ff9d4d" d="M13 1c.6 4-1.4 5.7-3.3 7.800C8.8 7.9 8.5 6.9 8.5 6 5.8 8 4 11 4 14.3 4 19 7.6 23 12 23s8-3.8 8-8.600C20 9 16.5 4.5 13 1z" />
      <path fill="#ffd84d" d="M12.3 11c.3 2.4-2.9 3.4-2.9 6.300A2.8 2.8 0 0 0 12.2 20c1.7 0 3-1.3 3-3 0-2.3-1.6-4.3-2.9-6z" />
    </svg>
  );
}
