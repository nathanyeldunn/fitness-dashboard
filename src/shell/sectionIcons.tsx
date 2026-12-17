import type { ComponentType, SVGProps } from "react";
import { IconBars, IconCalendarCheck, IconDumbbell, IconPerson, IconUtensils } from "../components/icons";
import type { SectionId } from "./nav";

export const SECTION_ICONS: Record<SectionId, ComponentType<SVGProps<SVGSVGElement>>> = {
  status: IconCalendarCheck,
  training: IconDumbbell,
  nutrition: IconUtensils,
  strength: IconBars,
  body: IconPerson,
};
