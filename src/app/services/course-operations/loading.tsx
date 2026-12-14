function Placeholder({ className }: { className: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-md bg-muted ${className}`} />;
}

export default function CourseOperationsLoading() {
  return (
    <main className="min-h-screen bg-muted/[0.12]">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-18 max-w-[1900px] items-center gap-3 px-5 lg:px-8">
          <Placeholder className="h-8 w-20" />
          <Placeholder className="h-5 w-40" />
        </div>
      </header>
      <div className="mx-auto max-w-[1900px] space-y-5 px-5 py-10 lg:px-8">
        <div className="flex items-center justify-between">
          <Placeholder className="h-8 w-64" />
          <Placeholder className="h-9 w-28" />
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => <Placeholder key={index} className="h-40 rounded-xl" />)}
        </div>
      </div>
    </main>
  );
}
