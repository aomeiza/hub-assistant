import os,sys,json,hashlib,subprocess
root=sys.argv[1]; T='team_Pw3YeUnrzZgcwnERUBFrjMcR'
H=['-H','Authorization: Bearer proxy-injected']
files=[]
for dp,dn,fn in os.walk(root):
    for f in fn:
        p=os.path.join(dp,f); rel=os.path.relpath(p,root); b=open(p,'rb').read()
        sha=hashlib.sha1(b).hexdigest()
        r=subprocess.run(['curl','-s','-o','/dev/null','-w','%{http_code}','-X','POST','https://api.vercel.com/v2/files?teamId='+T,*H,'-H','Content-Type: application/octet-stream','-H','x-vercel-digest: '+sha,'--data-binary','@'+p],capture_output=True,text=True)
        if r.stdout!='200': print('upload',rel,r.stdout); sys.exit(1)
        files.append({'file':rel,'sha':sha,'size':len(b)})
body={'name':'handsfree-hub','project':'handsfree-hub','files':files,'projectSettings':{'framework':None,'outputDirectory':'public'},'meta':{'change':sys.argv[2] if len(sys.argv)>2 else 'preview'}}
open(root+'/../body.json','w').write(json.dumps(body))
r=subprocess.run(['curl','-s','-X','POST','https://api.vercel.com/v13/deployments?teamId='+T+'&skipAutoDetectionConfirmation=1',*H,'-H','Content-Type: application/json','--data-binary','@'+root+'/../body.json'],capture_output=True,text=True)
d=json.loads(r.stdout); print(json.dumps({k:d.get(k) for k in ['id','url','target','readyState','error']}))
