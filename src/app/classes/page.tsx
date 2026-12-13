import ClassOverview from "@/components/classes/ClassOverview";
import { requireUser } from "@/lib/auth";
import { systemLink } from "@/lib/urls";

export const metadata = { title: "Class dashboard" };

export default async function ClassesHome() {
  const user = await requireUser({ system: "classes" });
  const has = (p: string) => user.permissions.includes(p);
  return (
    <ClassOverview
      name={user.name}
      can={{ portal: has("classes.portal"), people: has("classes.people"), classes: has("classes.classes") }}
      links={{
        portal: systemLink("classes", "/portal"),
        people: systemLink("classes", "/people"),
        student: systemLink("classes", "/people/"),
        timetable: systemLink("classes", "/timetable"),
        attendance: systemLink("classes", "/attendance"),
      }}
    />
  );
}
