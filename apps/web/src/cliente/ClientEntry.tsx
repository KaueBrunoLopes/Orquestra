import {createRoot} from 'react-dom/client';
import {Cliente,type PublicInfo} from './Cliente';
import '../style.css';
import '../shared/blueGray.css';
import '../shared/publicBlueGray.css';
export function mountClient(publicTagId:string,initialInfo:Promise<PublicInfo>){
 document.title='Orquestra Restaurante | Atendimento';
 createRoot(document.getElementById('root')!).render(<Cliente publicTagId={publicTagId} initialInfo={initialInfo}/>);
}
