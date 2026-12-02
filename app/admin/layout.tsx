'use client';

import Navigation from '@/components/Navigation';
import AdminSidebar from '@/components/admin/AdminSidebar';
import { SessionWarningModal } from '@/components/admin/SessionWarningModal';
import { useSessionManagement } from '@/hooks/use-session-management';
import { AdminAuthProvider, useAdminAuth } from '@/hooks/use-admin-auth';
import { usePathname, useRouter } from 'next/navigation';
import {
  ADMIN_ACCESS_RIGHT,
  ADMIN_PAGE,
  canAccessAdminPage,
  canAccessEventsAdmin,
  canAccessEventCheckIn,
  canAccessEventPaymentPath,
  canAccessMinistry,
  canAccessMinistryEvents,
  canAccessRight,
  canViewSystemLogs,
  ministryEventKeyFromAdminPath,
  ministryKeyFromAdminPath,
} from '@/lib/admin-pages';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useEffect } from 'react';
import { LogOut } from 'lucide-react';
import './admin-compact.css';

const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  '/admin': { title: 'Admin Dashboard', subtitle: 'Live counts for users, content, and payments.' },
  '/admin/users': { title: 'User Management', subtitle: 'Manage admin users and page access.' },
  '/admin/roles': { title: 'Roles', subtitle: 'Create and manage admin role definitions.' },
  '/admin/system-logs': { title: 'System Logs', subtitle: 'Every admin action with time, location, device and IP address.' },
  '/admin/devotions': { title: 'Devotions', subtitle: 'Write and publish daily devotions.' },
  '/admin/confessions': { title: 'Confessions', subtitle: 'Upload daily confession declarations.' },
  '/admin/see-you-in-church': { title: 'See You in Church', subtitle: 'Manage service invitation content.' },
  '/admin/services': { title: 'Services', subtitle: 'Manage service times and weekly schedules.' },
  '/admin/events': { title: 'Events', subtitle: 'Create and publish upcoming events.' },
  '/admin/ministry-events': { title: 'Ministry Events', subtitle: 'Review event registration applications for one ministry.' },
  '/admin/hr/dashboard': { title: 'HR Dashboard', subtitle: 'Track vacancies, applicants, applications, and hiring progress.' },
  '/admin/hr/applications': { title: 'Application Details', subtitle: 'Review the full applicant profile, answers, and documents.' },
  '/admin/hr': { title: 'HR Vacancies', subtitle: 'Manage vacancies and applicant reviews.' },
  '/admin/quote-of-month': { title: 'Qoutes', subtitle: 'Manage daily quotes.' },
  '/admin/page-images': { title: 'Homepage Images', subtitle: 'Update site imagery and page visuals.' },
  '/admin/ads-management': { title: 'Ads Management', subtitle: 'Manage promotional ads and placements.' },
  '/admin/video-declarations': { title: 'Video Declarations', subtitle: 'Publish video and audio declarations.' },
  '/admin/faqs': { title: 'FAQ', subtitle: 'Manage footer frequently asked questions.' },
  '/admin/prayerlines': { title: 'Prayerline', subtitle: 'Add, edit, hide, and order the prayerline numbers shown in the website footer.' },
  '/admin/hr/leadership': { title: 'Leadership Management', subtitle: 'Manage church administration and secretariat leadership, and choose who appears on the website.' },
  '/admin/livechat': { title: 'Live Chat Archive', subtitle: 'Review livestream chat messages.' },
  '/admin/about-page': { title: 'About Page', subtitle: 'Update about page content.' },
  '/admin/contact': { title: 'Contact Page', subtitle: 'Manage contact page details.' },
  '/admin/media': { title: 'Media Page', subtitle: 'Manage media page content.' },
  '/admin/news': { title: 'News', subtitle: 'Write, activate, deactivate and feature church and ministry news.' },
  '/admin/membership/dashboard': { title: 'Membership dashboard', subtitle: 'Membership statistics from the register.' },
  '/admin/membership/fields': { title: 'Membership fields', subtitle: 'Choose the details recorded for each member.' },
  '/admin/form-management': { title: 'Form management', subtitle: 'Set up the fields on admin forms, such as the HR create vacancy form.' },
  '/admin/membership': { title: 'Membership register', subtitle: 'Add, edit, search and download member records.' },
  '/admin/sermons/dashboard': { title: 'Sermon analytics', subtitle: 'How many people watch and listen to sermons.' },
  '/admin/store/merchandise/stats': { title: 'Branded item statistics', subtitle: 'Sales, revenue and stock for every branded item.' },
  '/admin/store/dashboard': { title: 'Store dashboard', subtitle: 'Bookshop payment KPIs and recent sales.' },
  '/admin/store/payments': { title: 'Book store payments', subtitle: 'All store PayChangu purchase records.' },
  '/admin/store/merchandise': { title: 'Branded items', subtitle: 'Add shirts, stickers, and other Hope Store goods.' },
  '/admin/store/branded-sales': { title: 'Branded item sales', subtitle: 'Sales of PICC branded items in person and on the website, with buyers, totals, and exports.' },
  '/admin/store/book-launch': { title: 'Book launch sales', subtitle: 'Record name, quantity, amount, contact, payment, and collection for book-launch purchases.' },
  '/admin/store': { title: 'Store Page', subtitle: 'Manage store content and products.' },
  '/admin/giving/dashboard': { title: 'Giving dashboard', subtitle: 'Donation KPIs and recent giving activity.' },
  '/admin/giving/payments': { title: 'Giving payments', subtitle: 'All giving and PayChangu donation records.' },
  '/admin/giving/types': { title: 'Giving types', subtitle: 'Tick options shown on the public Give form.' },
  '/admin/forms': { title: 'Forms Page', subtitle: 'Review submitted forms.' },
  '/admin/sermons': { title: 'Sermons Page', subtitle: 'Publish sermon content.' },
  '/admin/give': { title: 'Give Page', subtitle: 'Manage giving page content.' },
  '/admin/locations': { title: 'Church Locations', subtitle: 'Manage church location details.' },
  '/admin/zones': { title: 'Zones & Home Churches', subtitle: 'Manage zonal pastors and home church areas for the locations page.' },
  '/admin/event-check-in': { title: 'Ticket check-in', subtitle: 'Scan or enter a ticket code at the event entrance.' },
  '/admin/event-payments/dashboard': { title: 'Events payment dashboard', subtitle: 'Ticket sales, completion, and recent event payments.' },
  '/admin/event-payments/tickets': { title: 'Ticket KPIs', subtitle: 'Sold, remaining, checked in, and not checked in for each ticket package.' },
  '/admin/event-payments': { title: 'Events payment', subtitle: 'All event ticket payments.' },
};

const pathToAdminPage = (pathname: string | null) => {
  const path = pathname || '';
  if (path.startsWith('/admin/devotions')) return ADMIN_PAGE.DEVOTIONS;
  if (path.startsWith('/admin/confessions')) return ADMIN_PAGE.CONFESSIONS;
  if (path.startsWith('/admin/see-you-in-church')) return ADMIN_PAGE.SEE_YOU_IN_CHURCH;
  if (path.startsWith('/admin/services')) return ADMIN_PAGE.SERVICES;
  if (path.startsWith('/admin/events')) return ADMIN_PAGE.EVENTS;
  if (path.startsWith('/admin/hr/leadership')) return ADMIN_PAGE.LEADERSHIP;
  if (path.startsWith('/admin/hr')) return ADMIN_PAGE.HR_PAGE;
  if (path.startsWith('/admin/quote-of-month')) return ADMIN_PAGE.QUOTE_OF_MONTH;
  if (path.startsWith('/admin/page-images')) return ADMIN_PAGE.PAGE_IMAGES;
  if (path.startsWith('/admin/ads-management')) return ADMIN_PAGE.WEBSITE_ADS;
  if (path.startsWith('/admin/video-declarations')) return ADMIN_PAGE.VIDEO_DECLARATIONS;
  if (path.startsWith('/admin/livechat')) return ADMIN_PAGE.LIVECHAT;
  if (path.startsWith('/admin/schools/')) return ADMIN_PAGE.SCHOOLS_ENROLLMENT;
  if (path.startsWith('/admin/ministries/')) return null;
  if (path.startsWith('/admin/about-page')) return ADMIN_PAGE.ABOUT_PAGE;
  if (path.startsWith('/admin/contact')) return ADMIN_PAGE.CONTACT_PAGE;
  if (path.startsWith('/admin/media')) return ADMIN_PAGE.MEDIA_PAGE;
  if (path.startsWith('/admin/giving')) return ADMIN_PAGE.GIVE_PAGE;
  if (path.startsWith('/admin/store/dashboard') || path.startsWith('/admin/store/payments')) {
    return ADMIN_PAGE.STORE_PAGE;
  }
  if (path.startsWith('/admin/store')) return ADMIN_PAGE.STORE_PAGE;
  if (path.startsWith('/admin/forms')) return ADMIN_PAGE.FORMS_PAGE;
  if (path.startsWith('/admin/sermons')) return ADMIN_PAGE.SERMONS_PAGE;
  if (path.startsWith('/admin/give')) return ADMIN_PAGE.GIVE_PAGE;
  if (path.startsWith('/admin/zones')) return ADMIN_PAGE.HOME_CHURCHES_PAGE;
  if (path.startsWith('/admin/locations')) return ADMIN_PAGE.LOCATIONS_PAGE;
  if (path.startsWith('/admin/prayerlines')) return ADMIN_PAGE.PRAYERLINES;
  if (path.startsWith('/admin/membership')) return ADMIN_PAGE.MEMBERSHIP;
  if (path.startsWith('/admin/form-management')) return ADMIN_PAGE.FORM_MANAGEMENT;
  return null;
};

function AdminLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { showWarning, timeLeft, formatTime, extendSession, logout } = useSessionManagement();
  const { token, user, handleLogout } = useAdminAuth();

  const isLoginPage = (pathname || '').startsWith('/admin/login');

  useEffect(() => {
    if (!token && !isLoginPage) {
      router.replace('/admin/login');
    }

    if (token && isLoginPage) {
      router.replace('/admin');
    }
  }, [token, isLoginPage, router]);

  useEffect(() => {
    if (isLoginPage) {
      document.documentElement.classList.remove('admin-compact');
      return;
    }
    document.documentElement.classList.add('admin-compact');
    return () => document.documentElement.classList.remove('admin-compact');
  }, [isLoginPage]);

  useEffect(() => {
    const root = document.querySelector('[data-admin-content]');
    if (!root) return;

    const labelTables = () => {
      if (window.innerWidth >= 768) return;
      root.querySelectorAll('table').forEach((table) => {
        const headers = [...table.querySelectorAll('thead th')].map((header) =>
          (header.textContent || '').replace(/\s+/g, ' ').trim(),
        );
        table.querySelectorAll('tbody tr').forEach((row) => {
          [...row.children].forEach((cell, index) => {
            if (!(cell instanceof HTMLTableCellElement)) return;
            const label = headers[index] || '';
            if (label) cell.dataset.label = label;
            else delete cell.dataset.label;
          });
        });
      });
    };

    labelTables();
    const observer = new MutationObserver(labelTables);
    observer.observe(root, { childList: true, subtree: true });
    window.addEventListener('resize', labelTables);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', labelTables);
    };
  }, [pathname, token]);

  if (!token && !isLoginPage) {
    return null;
  }

  if (isLoginPage) {
    return (
      <>
        <Navigation />
        <main className="min-h-screen bg-background py-8">
          <div className="mx-auto max-w-lg px-4">
            {children}
          </div>
        </main>
      </>
    );
  }

  const requiredPage = pathToAdminPage(pathname);
  const requiredMinistryKey = ministryKeyFromAdminPath(pathname);
  const isUsersPage = (pathname || '').startsWith('/admin/users');
  const isRolesPage = (pathname || '').startsWith('/admin/roles');
  const meta =
    Object.entries(PAGE_META)
      .filter(([path]) => (path === '/admin' ? pathname === path : pathname?.startsWith(path)))
      .sort(([a], [b]) => b.length - a.length)[0]?.[1] || {
      title: 'Admin Portal',
      subtitle: 'Manage PICC website content.',
    };

  const isAuthorized = (() => {
    if (isUsersPage) return canAccessRight(user, ADMIN_ACCESS_RIGHT.USER_LIST);
    if (isRolesPage) return canAccessRight(user, ADMIN_ACCESS_RIGHT.ROLE_LIST);
    if ((pathname || '').startsWith('/admin/system-logs')) return canViewSystemLogs(user);
    if (requiredMinistryKey) return canAccessMinistry(user, requiredMinistryKey);
    const ministryEventKey = ministryEventKeyFromAdminPath(pathname);
    if (ministryEventKey) return canAccessMinistryEvents(user, ministryEventKey);
    if ((pathname || '').startsWith('/admin/event-check-in')) return canAccessEventCheckIn(user);
    if ((pathname || '').startsWith('/admin/event-payments')) return canAccessEventPaymentPath(user, pathname);
    if ((pathname || '').startsWith('/admin/events')) return canAccessEventsAdmin(user);
    if (!requiredPage) return true;
    return canAccessAdminPage(user, requiredPage);
  })();

  return (
    <>
      <main className="admin-shell h-screen overflow-hidden bg-muted/50 p-2">
        <div className="flex h-full gap-2">
          <AdminSidebar />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <header className="mb-2 flex h-11 shrink-0 items-center justify-between gap-3 rounded-lg border border-border/60 bg-card px-3 shadow-sm">
              <div className="min-w-0 md:hidden">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary/70">PICC Admin</p>
                <h1 className="truncate text-sm font-semibold leading-tight text-foreground">{meta.title}</h1>
              </div>
              <div className="ml-auto flex items-center gap-2">
                {user ? (
                  <div className="hidden text-right sm:block">
                    <p className="text-xs font-medium leading-tight text-foreground">{user.name}</p>
                  </div>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    handleLogout();
                    logout();
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Logout</span>
                </Button>
              </div>
            </header>
            <div data-admin-content className="flex-1 overflow-y-auto rounded-lg border border-border/60 bg-background p-3 pb-20 shadow-sm md:pb-3">
              {isAuthorized ? (
                children
              ) : (
                <div className="space-y-3 rounded-lg border border-border/60 bg-card p-4 shadow-sm">
                  <h1 className="text-base font-semibold">Not authorized</h1>
                  <p className="text-xs text-foreground/70">
                    You do not have access to this admin page. Please contact a super admin.
                  </p>
                  <Link href="/admin">
                    <Button variant="outline" size="sm">Back to Admin Hub</Button>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
      <SessionWarningModal
        isOpen={showWarning}
        timeLeft={timeLeft}
        formatTime={formatTime}
        onExtend={extendSession}
        onLogout={logout}
      />
    </>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AdminAuthProvider>
      <AdminLayoutContent>{children}</AdminLayoutContent>
    </AdminAuthProvider>
  );
}
