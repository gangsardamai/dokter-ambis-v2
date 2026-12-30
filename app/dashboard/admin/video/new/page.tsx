import Link from "next/link";
import { notFound } from "next/navigation";

import { Container, PageHeader } from "@/components/layout";
import { Card } from "@/components/ui";
import { VideoForm } from "@/components/video";
import { createVideoAction } from "../actions";
import {
  courseService,
  leaderAccessService,
  lessonService,
  profileService,
} from "@/services";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewVideoPage({
  searchParams,
}: {
  searchParams: Promise<{
    lessonId?: string;
    courseId?: string;
  }>;
}) {
  const { lessonId, courseId } = await searchParams;
  if ((lessonId && !UUID.test(lessonId)) || (courseId && !UUID.test(courseId))) {
    notFound();
  }

  const profile = await profileService.getCurrentProfile();
  if (!profile || profile.status !== "active" ||
      (profile.role !== "admin" && profile.role !== "leader")) {
    notFound();
  }

  const scopes = profile.role === "leader"
    ? await leaderAccessService.getScopes(profile.id)
    : [];
  const canManageCourse = (course: {
    id: string;
    organization_id: string;
    program_id: string;
  }) => profile.role === "admin" || scopes.some(
    (scope) => scope.course_id === course.id ||
      scope.organization_id === course.organization_id ||
      scope.program_id === course.program_id,
  );

  // Course explorer provides the lesson ID; never load the entire lessons table.
  const selectedLesson = lessonId
    ? await lessonService.getLessonById(lessonId)
    : null;
  if (lessonId && !selectedLesson) notFound();
  if (selectedLesson && courseId && selectedLesson.course_id !== courseId) notFound();

  const targetCourseId = selectedLesson?.course_id ?? courseId;
  const course = targetCourseId
    ? await courseService.getCourseById(targetCourseId)
    : null;
  if (targetCourseId && (!course || !canManageCourse(course))) notFound();

  const lessons = selectedLesson
    ? [selectedLesson]
    : course
      ? await lessonService.getLessonsByCourse(course.id)
      : [];
  const courses = course
    ? []
    : (await courseService.getCourses()).filter(canManageCourse);

  return (
    <Container>
      <PageHeader
        title="Tambah Video"
        description="Tambahkan video pembelajaran baru."
      />
      <Card>
        <div className="p-6">
          {!course ? (
            <form method="get" className="space-y-4">
              <label htmlFor="video-course" className="block text-sm font-semibold">
                Pilih Course
              </label>
              <select id="video-course" name="courseId" required defaultValue=""
                className="w-full rounded-lg border border-slate-300 px-3 py-2">
                <option value="" disabled>Pilih Course</option>
                {courses.map((item) => (
                  <option key={item.id} value={item.id}>{item.title}</option>
                ))}
              </select>
              <button type="submit" disabled={!courses.length}
                className="rounded-lg bg-blue-600 px-5 py-2 font-semibold text-white disabled:opacity-50">
                Lanjutkan
              </button>
              {!courses.length && <p>Belum ada course yang dapat dikelola.</p>}
            </form>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-700">{course.title}</p>
                <Link href="/dashboard/admin/video/new" className="text-sm font-semibold text-blue-600">
                  Ganti Course
                </Link>
              </div>
              {lessons.length ? (
                <VideoForm
                  key={selectedLesson?.id ?? course.id}
                  initialLessonId={selectedLesson?.id}
                  lessonOptions={lessons.map((lesson) => ({
                    value: lesson.id,
                    label: lesson.title,
                  }))}
                  submitLabel="Simpan"
                  showVideoOrder={false}
                  showDuration={false}
                  onSubmit={createVideoAction}
                />
              ) : (
                <p>Belum ada materi pada course ini.</p>
              )}
            </>
          )}
        </div>
      </Card>
    </Container>
  );
}
