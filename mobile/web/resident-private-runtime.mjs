// Explicit private application entry; does not alter or automatically connect the demo.
import {createResidentSession} from './resident-session.mjs';
import {mountPrivateResident} from './resident-private-ui.mjs';
export function mountAuthenticatedResident(root,{auth,request,year}={}){
 const session=createResidentSession({auth,request});
 return mountPrivateResident(root,{session,year});
}
