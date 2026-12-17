import './globals.css';
import type {ReactNode} from 'react';
export const metadata={title:'Xinyu · Mandarin Stories',description:'Learn Mandarin one conversation at a time.'};
export default function Layout({children}:{children:ReactNode}){
 return <html lang="en"><body>{children}</body></html>;
}
