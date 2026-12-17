import type {Metadata} from 'next';
import Link from 'next/link';

export const metadata: Metadata = {title: 'Drawing privacy | Little Makes'};

const privacy = {
  en: {
    home: 'Back to Little Makes',
    title: 'Drawing privacy',
    topics: [
      ['How we use your drawing', 'We use your upload to check that it’s a drawing and to prepare your preview. When enabled, our drawing recognition provider receives the image to perform that check. If you use an AI invitation and agree, OpenAI receives the drawing to create your artwork.'],
      ['Who can see it', 'Your upload and any generated artwork require the private browser session that created them. A session cookie gives your browser access to your preview.'],
      ['How to delete it', 'Choose Delete drawing on the upload screen or under Design in the gift selector to remove your upload and generated artwork from Little Makes.'],
    ],
  },
  he: {
    home: 'חזרה ל־Little Makes',
    title: 'פרטיות הציורים שלכם',
    topics: [
      ['איך משתמשים בציור', 'אנחנו משתמשים בתמונה כדי לבדוק שהיא ציור ולהכין תצוגה מקדימה. כששירות זיהוי הציורים פעיל, התמונה נשלחת אליו לבדיקה. אם תשתמשו בקוד הזמנה ותסכימו, הציור יישלח ל־OpenAI ליצירת העיצוב.'],
      ['מי יכול לראות אותו', 'הציור והעיצוב זמינים דרך סשן הדפדפן הפרטי שבו נוצרו. קובץ עוגייה מאפשר לדפדפן שלכם לגשת לתצוגה.'],
      ['איך מוחקים אותו', 'בחרו במחיקת הציור במסך ההעלאה, או תחת ״עיצוב״ במסך בחירת המתנות, כדי למחוק מ־Little Makes את התמונה והעיצוב שנוצר.'],
    ],
  },
};

export default async function PrivacyPage({searchParams}: {searchParams: Promise<{lang?: string | string[]}>}) {
  const lang = (await searchParams).lang === 'he' ? 'he' : 'en';
  const copy = privacy[lang];
  return <main className="drawing-privacy" lang={lang} dir={lang === 'he' ? 'rtl' : 'ltr'}>
    <Link href="/">{copy.home}</Link>
    <h1>{copy.title}</h1>
    {copy.topics.map(([title, description])=><section key={title}>
      <h2>{title}</h2>
      <p>{description}</p>
    </section>)}
  </main>;
}
