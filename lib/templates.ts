export const templates = [
 {id:'ceramic-mug',productId:'ceramic-mug',sample:'ceramic-mug',color:'yellow',name:'Morning mug',he:'ספל הבוקר',benefit:'Their drawing with your morning coffee.',benefitHe:'הציור שלהם עם הקפה של הבוקר.'},
 {id:'tote',productId:'tote',sample:'tote',color:'pink',name:'Everyday tote',he:'תיק ליום יום',benefit:'Take their artwork along.',benefitHe:'לוקחים את הציור לכל מקום.'},
 {id:'pendant',productId:'pendant',sample:'pendant',color:'lavender',name:'Keepsake necklace',he:'שרשרת למזכרת',benefit:'Their lines engraved on a pendant.',benefitHe:'הקווים שלהם חרוטים על תליון.'},
] as const;
export type TemplateId = typeof templates[number]['id'];
export const findTemplate = (id: string) => templates.find(template => template.id === id);
