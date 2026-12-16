/**
 * Kendi geometrik ikon setimiz (README §7.8): 24'lük ızgara, 1,75 dp çizgi, yuvarlak uç.
 * Güneş (kayıt), yıldız (işaret), tire (not), tahta (dikdörtgen içinde ufuk), damla (kart),
 * katmanlar (oturum), onay ve çarpı (test cevabı). Ana gezinmede ikon yok. İkon tek başına dokunulabilir değildir; düğme
 * içindeyse etiketi düğme taşır, bu yüzden ikon erişilebilirlik ağacından gizlenir.
 */
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { color as palette } from './tokens';

export const ICON_STROKE = 1.75;

export type IconName = 'sun' | 'star' | 'dash' | 'board' | 'drop' | 'layers' | 'check' | 'cross' | 'play' | 'stop';

type Props = { name: IconName; size?: number; color?: string };

export function Icon({ name, size = 24, color = palette.chalk }: Props) {
  const stroke = { stroke: color, strokeWidth: ICON_STROKE, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {name === 'sun' && (
        <>
          <Circle cx={12} cy={12} r={4.5} {...stroke} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
            const r = (a * Math.PI) / 180;
            return (
              <Line
                key={a}
                x1={12 + Math.cos(r) * 7.5}
                y1={12 + Math.sin(r) * 7.5}
                x2={12 + Math.cos(r) * 9.75}
                y2={12 + Math.sin(r) * 9.75}
                {...stroke}
              />
            );
          })}
        </>
      )}
      {name === 'star' && (
        // Dört kollu, ince yıldız: gündüz göğünde bir işaret.
        <Path d="M12 3.5 L13.6 10.4 L20.5 12 L13.6 13.6 L12 20.5 L10.4 13.6 L3.5 12 L10.4 10.4 Z" {...stroke} />
      )}
      {name === 'dash' && <Line x1={7} y1={12} x2={17} y2={12} {...stroke} />}
      {name === 'board' && (
        <>
          <Rect x={3.5} y={5.5} width={17} height={13} rx={1.5} {...stroke} />
          <Line x1={3.5} y1={13} x2={20.5} y2={13} {...stroke} />
        </>
      )}
      {name === 'drop' && <Path d="M12 3.5 C12 3.5 6.5 10 6.5 14 A5.5 5.5 0 0 0 17.5 14 C17.5 10 12 3.5 12 3.5 Z" {...stroke} />}
      {name === 'layers' && (
        <>
          <Rect x={4} y={5} width={16} height={3.5} {...stroke} />
          <Rect x={4} y={10.25} width={16} height={3.5} {...stroke} />
          <Rect x={4} y={15.5} width={16} height={3.5} {...stroke} />
        </>
      )}
      {name === 'check' && <Path d="M5.5 12.5 L10 17 L18.5 7.5" {...stroke} />}
      {name === 'cross' && <Path d="M7 7 L17 17 M17 7 L7 17" {...stroke} />}
      {name === 'play' && <Path d="M8 5.5 L18.5 12 L8 18.5 Z" {...stroke} />}
      {name === 'stop' && <Rect x={6.5} y={6.5} width={11} height={11} rx={1} {...stroke} />}
    </Svg>
  );
}

export const iconNames: readonly IconName[] = [
  'sun',
  'star',
  'dash',
  'board',
  'drop',
  'layers',
  'check',
  'cross',
  'play',
  'stop',
];
