import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  LazyMotion,
  domAnimation,
  m,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
} from "framer-motion";
import { useDragStore, type DragItem, type DragLanding } from "../../stores/dragStore";
import { useImagesStore } from "../../stores/images";
import {
  STACK_CARD_HEIGHT,
  STACK_CARD_WIDTH,
  STACK_MAX_CARDS,
  fanOffset,
  isInView,
} from "../../utils/dragStack";
import { getThumbnailSrc } from "../../utils/utilities";
import { FolderIcon } from "@/components/ui/icons";

const GATHER_MS = 220;
const LANDING_MS = 300;
const HANDOFF_MS = 140;
const FOLLOW_SPRINGS = [
  { stiffness: 3000, damping: 110 },
  { stiffness: 900, damping: 50 },
  { stiffness: 620, damping: 42 },
  { stiffness: 480, damping: 37 },
];
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const mix = (from: number, to: number, t: number) => from + (to - from) * t;

function paintPicture(canvas: HTMLCanvasElement, picture: HTMLImageElement) {
  if (!picture.complete || picture.naturalWidth === 0) return;
  const ratio = Math.min(1, 480 / picture.naturalWidth);
  canvas.width = picture.naturalWidth * ratio;
  canvas.height = picture.naturalHeight * ratio;
  canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
}

function StackCard({
  item,
  depth,
  shown,
  total,
  pointer,
  landing,
}: {
  item: DragItem;
  depth: number;
  shown: number;
  total: number;
  pointer: { x: number; y: number };
  landing: DragLanding | null;
}) {
  const image = useImagesStore((s) =>
    item.kind === "image" ? s.imagesMap.get(item.id) : undefined,
  );
  const thumbnail = image && getThumbnailSrc(image);
  const move = useReducedMotion() ? "jump" : "set";
  const x = useSpring(item.origin?.x ?? pointer.x, FOLLOW_SPRINGS[depth]);
  const y = useSpring(item.origin?.y ?? pointer.y, FOLLOW_SPRINGS[depth]);
  const scale = useSpring((item.origin?.width ?? STACK_CARD_WIDTH) / STACK_CARD_WIDTH, {
    stiffness: 300,
    damping: 32,
  });
  const tilt = useSpring(useTransform(useVelocity(x), [-1200, 1200], [-13, 13]), {
    stiffness: 200,
    damping: 24,
  });
  const settle = useMotionValue(0);
  const pickedUpAt = useRef<number | null>(null);
  const opacity = useMotionValue(1);
  const rotate = useTransform(() => tilt.get() * settle.get());
  const flight = useRef<{
    x: number;
    y: number;
    scale: number;
    settle: number;
    startedAt: number;
  } | null>(null);
  const hidden = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    if (canvasRef.current && item.picture) paintPicture(canvasRef.current, item.picture);
  }, [item.picture]);

  useEffect(() => {
    x[move](pointer.x);
    y[move](pointer.y);
    scale[move](0.95);
  }, [x, y, scale, move, pointer]);

  useEffect(() => {
    if (landing) return;
    const follow = (e: PointerEvent) => {
      x[move](e.clientX);
      y[move](e.clientY);
    };
    window.addEventListener("pointermove", follow, true);
    return () => window.removeEventListener("pointermove", follow, true);
  }, [x, y, move, landing]);

  const findTarget = () => {
    const selector = landing?.find(item);
    return selector ? document.querySelector<HTMLElement>(selector) : null;
  };

  const reveal = () => {
    hidden.current?.style.removeProperty("opacity");
    hidden.current = null;
  };

  const hideTarget = () => {
    const target = findTarget();
    if (landing?.isAbsorbed || hidden.current || !target?.dataset.playlistImageId) return;
    target.style.opacity = "0";
    hidden.current = target;
  };

  const hideOnLanding = useEffectEvent(hideTarget);
  useLayoutEffect(() => {
    hideOnLanding();
    return reveal;
  }, [landing]);

  useAnimationFrame((now) => {
    if (!landing) {
      pickedUpAt.current ??= now;
      settle.set(easeOut(Math.min((now - pickedUpAt.current) / GATHER_MS, 1)));
      return;
    }
    flight.current ??= {
      x: x.get(),
      y: y.get(),
      scale: scale.get(),
      settle: settle.get(),
      startedAt: now,
    };
    const from = flight.current;
    const elapsed = now - from.startedAt;
    const progress = move === "jump" ? 1 : easeOut(Math.min(elapsed / LANDING_MS, 1));
    const target = findTarget();
    const isReachable =
      target && (landing.isAbsorbed || target.dataset.playlistImageId || isInView(target));
    const rect = isReachable
      ? (target.querySelector(".neo-polaroid-image") ?? target).getBoundingClientRect()
      : null;
    settle.set(from.settle * (1 - progress));
    if (rect) {
      x.jump(mix(from.x, rect.x + rect.width / 2, progress));
      y.jump(mix(from.y, rect.y + rect.height / 2, progress));
    }
    const width = rect && !landing.isAbsorbed ? rect.width : STACK_CARD_WIDTH * 0.4;
    scale.jump(mix(from.scale, width / STACK_CARD_WIDTH, progress));
    if (landing.isAbsorbed || !rect) {
      opacity.set(1 - progress);
    } else if (elapsed < LANDING_MS) {
      hideTarget();
    } else {
      reveal();
      opacity.set(Math.max(0, 1 - (elapsed - LANDING_MS) / HANDOFF_MS));
    }
  });

  const fan = fanOffset(depth, shown);
  const lastCard = fanOffset(shown - 1, shown);
  const fanX = useTransform(() => fan.x * settle.get());
  const fanY = useTransform(() => fan.y * settle.get());
  const fanRotate = useTransform(() => fan.rotate * settle.get());

  return (
    <m.div
      className="pointer-events-none fixed left-0 top-0"
      style={{ x, y, rotate, opacity, zIndex: 1000 - depth }}
    >
      <m.div style={{ x: fanX, y: fanY, rotate: fanRotate, scale }}>
        <div
          className="neo-mini-card absolute overflow-hidden rounded-[var(--wp-radius-md)] bg-base-300 shadow-xl"
          style={{
            width: STACK_CARD_WIDTH,
            height: STACK_CARD_HEIGHT,
            left: -STACK_CARD_WIDTH / 2,
            top: -STACK_CARD_HEIGHT / 2,
          }}
        >
          {item.picture && (
            <canvas ref={canvasRef} className="absolute inset-0 size-full object-cover" />
          )}
          {thumbnail ? (
            <img
              src={thumbnail}
              alt=""
              decoding="sync"
              draggable={false}
              className="relative size-full object-cover"
            />
          ) : (
            item.kind === "folder" && <FolderIcon className="m-auto h-full w-12 text-primary" />
          )}
        </div>
      </m.div>
      {depth === 0 && total > 1 && !landing && (
        <m.span
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          className="absolute flex h-6.5 min-w-6.5 -translate-1/2 items-center justify-center rounded-[calc(var(--wp-radius-md)*2)] bg-primary px-1.5 text-sm font-bold tabular-nums text-primary-content shadow-md"
          style={{
            left: lastCard.x + STACK_CARD_WIDTH / 2,
            top: lastCard.y - STACK_CARD_HEIGHT / 2 + 10,
          }}
        >
          {total}
        </m.span>
      )}
    </m.div>
  );
}

export default function DragStack() {
  const stack = useDragStore((s) => s.stack);
  const landing = stack?.landing ?? null;

  useEffect(() => {
    if (!landing) return;
    const timer = setTimeout(() => useDragStore.setState({ stack: null }), LANDING_MS + HANDOFF_MS);
    return () => clearTimeout(timer);
  }, [landing]);

  if (!stack) return null;
  const shown = stack.items.slice(0, STACK_MAX_CARDS);
  return createPortal(
    <LazyMotion features={domAnimation}>
      {shown.map((item, depth) => (
        <StackCard
          key={`${stack.startedAt}-${item.kind}-${item.id}`}
          item={item}
          depth={depth}
          shown={shown.length}
          total={stack.items.length}
          pointer={stack.pointer}
          landing={landing}
        />
      ))}
    </LazyMotion>,
    document.body,
  );
}
