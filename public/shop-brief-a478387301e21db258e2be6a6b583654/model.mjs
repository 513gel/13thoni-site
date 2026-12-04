export const DRAFT_KEY='oni-woodworking-shop-brief-v1';
export const SCHEMA='13thoni.woodworking-shop-questionnaire';
export const sections=[
 {id:'products',title:'What would you sell first?',intro:'One to three things is plenty. Give a rough price, size or weight if you know it.',products:true},
 {id:'delivery',title:'How would orders get to people?',intro:'Choose any that fit, including a mix of local and shipped orders.',fields:[
  {key:'methods',label:'Getting orders to buyers',type:'checks',options:[['shipping','Shipping'],['localPickup','Local pickup'],['localDelivery','Local delivery']]},
  {key:'areas',label:'Where would you sell or deliver?',placeholder:'Local area, the US, or somewhere else'},
  {key:'typicalLeadTime',label:'How long does a typical order take?',placeholder:'For example, ready now or about two weeks'},
  {key:'weeklyCapacity',label:'How many orders could you handle in a week?',placeholder:'A rough number or range'},
  {key:'fulfillment',label:'Who would pack and fulfill orders?',placeholder:'You, someone helping in the shop, or not decided'}]},
 {id:'goals',title:'What would make the first few months a win?',fields:[
  {key:'firstMonthsWin',label:'What matters most right now?',type:'checks',options:[['aFewSales','Making the first few sales'],['testProducts','Finding out which items sell'],['localLeads','Getting local inquiries'],['steadyOrders','Building steady orders'],['other','Something else']]},
  {key:'otherGoal',label:'Anything more specific?',placeholder:'What would feel like a good start?'},
  {key:'currentBuyerSources',label:'Where do buyers come from now, if anywhere?',type:'textarea',placeholder:'Word of mouth, markets, social media, or no buyers yet'}]},
 {id:'assets',title:'What’s already ready?',intro:'A rough inventory is enough. Public links only—no passwords or private account details.',fields:[
  {key:'ready',label:'What do you already have?',type:'checks',options:[['productPhotos','Product photos'],['workshopClips','Workshop photos or video'],['descriptions','Product descriptions'],['pricing','Prices worked out'],['etsy','Etsy account or shop'],['otherStore','Another storefront or website'],['instagram','Instagram'],['facebook','Facebook'],['pinterest','Pinterest']]},
  {key:'publicLinks',label:'Any public links you want us to look at?',type:'textarea',placeholder:'Shop or public social-profile links. Leave blank if there aren’t any.'},
  {key:'futurePhotoHelp',label:'Who could take photos or video going forward?',placeholder:'You, someone you know, or help would be needed'}]},
 {id:'handoff',title:'Which jobs would you most like to hand off?',intro:'Pick up to three priorities. You can change your picks.',fields:[
  {key:'priorities',label:'Your top priorities',type:'checks',limit:3,options:[['listings','Writing and updating listings'],['contentScheduling','Captions and scheduling posts'],['commentsMessages','Comments or DMs'],['routineQuestions','Routine customer questions'],['orderUpdates','Order and shipping updates'],['stock','Keeping stock up to date'],['customQuoteIntake','Collecting custom-quote requests'],['returnsRefunds','Returns or refunds']]}]},
 {id:'approvals',title:'What needs your say-so?',intro:'This only helps us plan. Nothing here turns on automatic posting, pricing or refunds.',fields:[
  ...[['standardFaqs','Standard FAQs','Care instructions or pickup hours'],['publicPosts','Public posts','A normal product post or workshop clip'],['customPrices','Custom prices','A price for a one-off request'],['rushDates','Rush dates','Promising an earlier delivery date'],['damageComplaints','Damage complaints','A buyer reports a broken item'],['refunds','Refunds','Offering money back']].map(([key,label,help])=>({key,label,help,type:'select',options:[['automatic','Can go out on its own'],['quickApproval','Quick approval first'],['humanEveryTime','A person every time']]})),
  {key:'escalationRole',label:'Who should step in when something needs a person?',placeholder:'A role such as you or the shop owner—no private contact details needed'},
  {key:'checkInFrequency',label:'How often could that person realistically check in?',placeholder:'A few times a day, once a day, a few times a week…'}]},
 {id:'budget',title:'What amount of time and money feels realistic?',intro:'Rough numbers are fine. “Not sure yet” is a useful answer here too.',fields:[
  {key:'weeklyInvolvement',label:'How involved would you like to be each week?',placeholder:'Minutes or hours, and what you’d like to keep doing'},
  {key:'monthlyToolBudget',label:'What monthly tool budget would feel comfortable?',placeholder:'Include a currency if useful. Zero or not sure is fine.'},
  {key:'paidShopHelp',label:'Would you pay someone to run the shop if needed?',type:'select',options:[['yes','Yes'],['maybe','Maybe, depending on the work and cost'],['no','No, not right now']]},
  {key:'storePreference',label:'Any preference for where to start?',type:'select',options:[['etsy','Etsy'],['independentStore','An independent online store'],['localFirst','Local-first sales'],['openToOptions','Open to options']]}]},
 {id:'other',title:'Anything else we should know?',fields:[
  {key:'notes',label:'What might make the shop easier or harder to run?',type:'textarea',placeholder:'Time constraints, seasonal work, storage space, things you love or want to avoid…'}]}
];
export function documentFor(answers,now=new Date()){
 return {schema:SCHEMA,schemaVersion:1,savedAt:now.toISOString(),sharingMethod:'download_and_send',answers};
}
export function parseDraft(raw){
 if(typeof raw!=='string'||raw.length>100000)return null;
 try{const data=JSON.parse(raw);return data?.schema===SCHEMA&&data.schemaVersion===1&&data.answers&&typeof data.answers==='object'&&!Array.isArray(data.answers)?data:null;}catch{return null;}
}
