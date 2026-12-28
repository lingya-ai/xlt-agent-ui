"use client";

import { cn } from "../../ui/lib/utils";
import { motion, useReducedMotion } from "motion/react";
import {
  type ComponentType,
  type CSSProperties,
  type ElementType,
  type JSX,
  memo,
  useMemo,
} from "react";

export interface TextShimmerProps {
  children: string;
  as?: ElementType;
  className?: string;
  duration?: number;
  spread?: number;
}

const MOTION_COMPONENT_CACHE = new Map<
  ElementType,
  ComponentType<Record<string, unknown>>
>();

function getMotionComponent(
  component: ElementType,
): ComponentType<Record<string, unknown>> {
  const cached = MOTION_COMPONENT_CACHE.get(component);
  if (cached) {
    return cached;
  }
  const created = motion.create(
    component as keyof JSX.IntrinsicElements,
  ) as unknown as ComponentType<Record<string, unknown>>;
  MOTION_COMPONENT_CACHE.set(component, created);
  return created;
}

const ShimmerComponent = ({
  children,
  as: Component = "p",
  className,
  duration = 2,
  spread = 2,
}: TextShimmerProps) => {
  const prefersReducedMotion = useReducedMotion();

  const dynamicSpread = useMemo(
    () => (children?.length ?? 0) * spread,
    [children, spread],
  );

  if (prefersReducedMotion) {
    const StaticComponent = Component as ComponentType<{
      className?: string;
      children?: string;
    }>;
    return (
      <StaticComponent
        className={cn("inline-block text-muted-foreground", className)}
      >
        {children}
      </StaticComponent>
    );
  }

  const MotionComponent = getMotionComponent(Component);

  return (
    <MotionComponent
      animate={{ backgroundPosition: "0% center" }}
      className={cn(
        "relative inline-block bg-[length:250%_100%,auto] bg-clip-text text-transparent",
        "[--bg:linear-gradient(90deg,transparent_calc(50%-var(--spread)),var(--color-background),transparent_calc(50%+var(--spread)))] [background-repeat:no-repeat,padding-box]",
        className,
      )}
      initial={{ backgroundPosition: "100% center" }}
      style={
        {
          "--spread": `${dynamicSpread}px`,
          backgroundImage:
            "var(--bg), linear-gradient(var(--color-muted-foreground), var(--color-muted-foreground))",
        } as CSSProperties
      }
      transition={{
        repeat: Number.POSITIVE_INFINITY,
        duration,
        ease: "linear",
      }}
    >
      {children}
    </MotionComponent>
  );
};

export const Shimmer = memo(ShimmerComponent);
