import { z } from "zod";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { AddressBookDetail } from "@/components/address-books/address-book-detail";
import { CourseExtraMenu } from "@/components/course-operations/course-extra-menu";
import { BackLink } from "@/components/layout/back-link";
import { PendingLinkLabel } from "@/components/navigation/pending-link-label";
import { Button } from "@/components/ui/button";
import { loadAddressBookContactsPage } from "@/lib/address-books/load";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ page?: string; q?: string; sort?: string; courseId?: string; contact?: string }>;
};

const CONTACTS_PER_PAGE = 100;

export default async function AddressBookDetailPage({
  params,
  searchParams,
}: Props) {
  const { bookId } = await params;
  const queryParams = await searchParams;
  const contactId = queryParams.contact;
  if (contactId !== undefined && !z.uuid().safeParse(contactId).success) notFound();
  const requestedPage = Number.parseInt(queryParams.page ?? "1", 10);
  const page =
    !contactId && Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const keyword = contactId ? "" : (queryParams.q ?? "").trim();
  const sort = queryParams.sort === "nameDesc" ? "nameDesc" : "nameAsc";
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) redirect("/login");

  const { data: book } = await supabase
    .from("address_books")
    .select("id,name,contact_count,updated_at")
    .eq("id", bookId)
    .maybeSingle();
  if (!book) notFound();
  const course = queryParams.courseId ? (await supabase.from("courses").select("id")
    .eq("id", queryParams.courseId).eq("free_address_book_id", book.id).maybeSingle()).data : null;

  const contactsResult = await loadAddressBookContactsPage(supabase, bookId, {
    page,
    pageSize: CONTACTS_PER_PAGE,
    contactId,
    keyword,
    sort,
  });
  if (contactId && !contactsResult.contacts.length) notFound();
  const totalContacts = contactId ? contactsResult.contacts.length : keyword
    ? contactsResult.totalCount
    : Math.max(book.contact_count, contactsResult.totalCount);

  return (
    <main className="min-h-screen">
      <header className="border-b">
        <div className="mx-auto flex h-18 max-w-[1900px] items-center px-5 lg:px-8">
          <Button variant="ghost" size="sm" asChild>
            <BackLink href="/services/address-books">
              <PendingLinkLabel
                idle={
                  <>
                    <ArrowLeft />
                    뒤로가기
                  </>
                }
                pending="이동 중"
              />
            </BackLink>
          </Button>
          <div className="mx-3 h-5 w-px bg-border" />
          <span className="font-semibold">{book.name}</span>
          {course && <CourseExtraMenu courseId={course.id} compact className="ml-auto" />}
        </div>
      </header>
      <div className="mx-auto max-w-[1900px] px-5 py-8 lg:px-8">
        <AddressBookDetail
          mode="manager"
          courseId={course?.id}
          book={book}
          focusedContactId={contactId}
          contacts={contactsResult.contacts}
          totalContacts={totalContacts}
          currentPage={page}
          contactsPerPage={CONTACTS_PER_PAGE}
          initialKeyword={keyword}
          initialSort={sort}
          templates={[]}
          history={[]}
        />
      </div>
    </main>
  );
}
